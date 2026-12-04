/**
 * useCustomerRecord — regression coverage for the optimistic-update bug class
 * (measured audit 2026-07-27): selectCustomer's detail GET had a completely EMPTY
 * catch (the worst variant — the drawer sat on the light row forever with NO signal
 * a load failed) and updateCustomer's PATCH reverted nothing on failure, leaving a
 * rejected value on screen in every slice as if the server had saved it. Assert the
 * SEAM (§13): the exact request, the optimistic write, and that a rejection restores
 * ONLY the patched field(s) in every touched slice (list row, selected, detail)
 * without clobbering an unrelated field.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { useCustomerRecord } from './useCustomerRecord'
import type { Customer } from '@/types/customer'

// LIVE-DATA-1: the hook under test reads the query client only to invalidate after a write.
const mockInvalidate = vi.hoisted(() => vi.fn())
vi.mock('@tanstack/react-query', async () => ({
  ...(await vi.importActual<object>('@tanstack/react-query')),
  useQueryClient: () => ({ invalidateQueries: mockInvalidate }),
}))
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...actual, default: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn() } }
})
vi.mock('@/lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }))

import api from '@/lib/api'
import { notifyError } from '@/lib/notify'

const mockedGet   = vi.mocked(api.get)
const mockedPatch = vi.mocked(api.patch)
const t = ((k: string) => k) as unknown as import('i18next').TFunction

beforeEach(() => vi.clearAllMocks())

import { customer } from './useCustomerRecord.testKit'

// Harness with real state so the optimistic write → revert-on-failure is observable
// (mirrors useApplicationDrawerActions.test.ts's harness).
function harness(initial: Customer[]) {
  return renderHook(() => {
    const [customers, setCustomers] = useState<Customer[]>(initial)
    const [total, setTotal] = useState(initial.length)
    const record = useCustomerRecord({ setCustomers, setTotal, users: [], t })
    return { customers, total, record }
  })
}

describe('useCustomerRecord · selectCustomer error signalling', () => {
  it('notifies the user when the detail fetch fails (was a fully silent catch)', async () => {
    mockedGet.mockRejectedValue({ response: { status: 500 } })
    const r = harness([customer({ id: 1 })])
    act(() => { r.result.current.record.selectCustomer(customer({ id: 1 })) })
    await waitFor(() => expect(notifyError).toHaveBeenCalledWith('common:actionFailed'))
    // The light row still shows — no silent blank drawer.
    expect(r.result.current.record.selected?.id).toBe(1)
  })

  it('does not notify once a different customer has since been opened', async () => {
    // Each api.get call gets its own reject callback, indexed by call order.
    const rejectors: Array<(err: unknown) => void> = []
    mockedGet.mockImplementation(() => new Promise((_, rej) => { rejectors.push(rej) }))
    const r = harness([customer({ id: 1 }), customer({ id: 2 })])
    act(() => { r.result.current.record.selectCustomer(customer({ id: 1 })) })
    // The user moves on to a second customer before the first (now-stale) fetch settles.
    act(() => { r.result.current.record.selectCustomer(customer({ id: 2 })) })
    act(() => { rejectors[0]({ response: { status: 500 } }) })
    await new Promise(res => setTimeout(res, 0))
    expect(notifyError).not.toHaveBeenCalled()
  })
})

describe('useCustomerRecord · updateCustomer', () => {
  it('PATCHes the mapped body and keeps the new value when the server accepts', async () => {
    mockedPatch.mockResolvedValue({})
    const r = harness([customer({ id: 1, name: 'Old name' })])
    act(() => { r.result.current.record.updateCustomer(1, { name: 'New name' }) })
    expect(mockedPatch).toHaveBeenCalledWith('/customers/1', { name: 'New name' })
    await waitFor(() => expect(r.result.current.customers[0].name).toBe('New name'))
    // LIVE-DATA-1: the KPI/stats query refreshes after the PATCH resolves.
    await waitFor(() => expect(mockInvalidate).toHaveBeenCalledWith({ queryKey: ['customers', 'stats'] }))
    expect(notifyError).not.toHaveBeenCalled()
  })

  it('reverts ONLY the patched field on the list row and reports the server message on failure', async () => {
    mockedPatch.mockRejectedValue({ response: { status: 422, data: { message: 'Naam is verplicht' } } })
    const r = harness([customer({ id: 1, name: 'Old name', city: 'Utrecht' })])
    act(() => { r.result.current.record.updateCustomer(1, { name: '' }) })
    expect(r.result.current.customers[0].name).toBe('') // optimistic
    await waitFor(() => expect(r.result.current.customers[0].name).toBe('Old name')) // reverted
    expect(r.result.current.customers[0].city).toBe('Utrecht') // untouched field survives
    expect(notifyError).toHaveBeenCalledWith('Naam is verplicht')
  })

  // STATUS-OVERRIDE-REVERT-1: the resolved boolean lets a drawer-local override
  // (useCustomerDrawerActions' status/phase/owner) clear itself when the write
  // is refused — the page-level revert above can't reach that separate state.
  it('resolves true on a successful save', async () => {
    mockedPatch.mockResolvedValueOnce({})
    const r = harness([customer({ id: 1, name: 'Old name' })])
    await expect(act(() => r.result.current.record.updateCustomer(1, { name: 'New name' }))).resolves.toBe(true)
  })

  it('resolves false on a rejected save', async () => {
    mockedPatch.mockRejectedValueOnce({ response: { status: 422, data: { message: 'Naam is verplicht' } } })
    const r = harness([customer({ id: 1, name: 'Old name' })])
    await expect(act(() => r.result.current.record.updateCustomer(1, { name: '' }))).resolves.toBe(false)
  })

  it('reverts the open drawer (selected + detail) alongside the list row on failure', async () => {
    mockedGet.mockResolvedValue({ data: { id: 1, name: 'Old name' } })
    const r = harness([customer({ id: 1, name: 'Old name' })])
    act(() => { r.result.current.record.selectCustomer(customer({ id: 1, name: 'Old name' })) })
    await waitFor(() => expect(r.result.current.record.detail?.id).toBe(1))

    mockedPatch.mockRejectedValue({ response: { status: 500 } })
    act(() => { r.result.current.record.updateCustomer(1, { name: 'Rejected name' }) })
    expect(r.result.current.record.selected?.name).toBe('Rejected name') // optimistic
    expect(r.result.current.record.detail?.name).toBe('Rejected name')   // optimistic
    await waitFor(() => expect(r.result.current.record.selected?.name).toBe('Old name'))
    expect(r.result.current.record.detail?.name).toBe('Old name')
    expect(notifyError).toHaveBeenCalledWith('common:actionFailed')
  })

  it('is a no-op PATCH when the patch maps to no known field', () => {
    const r = harness([customer({ id: 1 })])
    act(() => { r.result.current.record.updateCustomer(1, { unknownField: 'x' }) })
    expect(mockedPatch).not.toHaveBeenCalled()
  })

  // CUST-SOURCE-FE-1: the drawer's source picker must actually reach the PATCH
  // body — FIELD_MAP is an allowlist, so a missing entry would silently drop it.
  it('maps source to its API key', async () => {
    mockedPatch.mockResolvedValue({})
    const r = harness([customer({ id: 1, source: '' })])
    act(() => { r.result.current.record.updateCustomer(1, { source: 'Google' }) })
    expect(mockedPatch).toHaveBeenCalledWith('/customers/1', { source: 'Google' })
  })

  // BEDRIJFSTEKST-1: the dead tone_of_voice / recruitment_problems columns were
  // dropped and merged into description — the PATCH map must not contain them.
  it('does not PATCH tone_of_voice or recruitment_problems (dead columns)', () => {
    mockedPatch.mockResolvedValue({})
    const r = harness([customer({ id: 1 })])
    act(() => { r.result.current.record.updateCustomer(1, { description: 'Bedrijfstekst' }) })
    const body = mockedPatch.mock.calls[0]?.[1] as Record<string, unknown>
    expect(body).not.toHaveProperty('tone_of_voice')
    expect(body).not.toHaveProperty('recruitment_problems')
  })

  // KLANT-BLACKLIST-PROMPT-1: status + blacklistReason travel in ONE PATCH — the
  // BE guard validates the transition together with the reason (CustomerStatusGuard).
  it('maps blacklistReason to blacklist_reason alongside status in one PATCH', async () => {
    mockedPatch.mockResolvedValue({})
    const r = harness([customer({ id: 1, status: 'available' })])
    act(() => { r.result.current.record.updateCustomer(1, { status: 'bl', blacklistReason: 'Fraude' }) })
    expect(mockedPatch).toHaveBeenCalledWith('/customers/1', { status: 'bl', blacklist_reason: 'Fraude' })
  })

  // JOB-CONTACT-1 (Danny 28-07): the customer's own e-mail/phone Contact card —
  // FIELD_MAP must send the exact API keys, not silently drop them.
  it('maps email/phone to their API keys', async () => {
    mockedPatch.mockResolvedValue({})
    const r = harness([customer({ id: 1, email: 'old@rivas.nl', phone: '010-000' })])
    act(() => { r.result.current.record.updateCustomer(1, { email: 'new@rivas.nl', phone: '010-111' }) })
    expect(mockedPatch).toHaveBeenCalledWith('/customers/1', { email: 'new@rivas.nl', phone: '010-111' })
    await waitFor(() => expect(r.result.current.customers[0].email).toBe('new@rivas.nl'))
    expect(r.result.current.customers[0].phone).toBe('010-111')
  })

  // I18N-1 (BE 5a109b00): the visit address's second line travels as address_line_2 —
  // FIELD_MAP is an allowlist, so a missing entry would silently drop it.
  it('maps addressLine2 to address_line_2', () => {
    mockedPatch.mockResolvedValue({})
    const r = harness([customer({ id: 1 })])
    act(() => { r.result.current.record.updateCustomer(1, { addressLine2: 'Gebouw B' }) })
    expect(mockedPatch).toHaveBeenCalledWith('/customers/1', { address_line_2: 'Gebouw B' })
  })

  // FACTUURADRES-1 (Danny 2026-08-01): the invoice-address block. A key MISSING from
  // FIELD_MAP is silently dropped before the request is built, so the assertion is on
  // the exact PATCH body — the seam, not the callback.
  it('maps the invoice address to its billing_* API keys', async () => {
    mockedPatch.mockResolvedValue({})
    const r = harness([customer({ id: 1 })])
    act(() => {
      r.result.current.record.updateCustomer(1, {
        billingPoBox: 'Postbus 1234', billingStreet: 'Keizersgracht', billingHouseNumber: '7',
        billingHouseNumberSuffix: 'B', billingPostalCode: '1015 CJ', billingCity: 'Amsterdam',
        billingCountry: 'NL',
      })
    })
    expect(mockedPatch).toHaveBeenCalledWith('/customers/1', {
      billing_po_box: 'Postbus 1234', billing_street: 'Keizersgracht', billing_house_number: '7',
      billing_house_number_suffix: 'B', billing_postcode: '1015 CJ', billing_city: 'Amsterdam',
      billing_country: 'NL',
    })
    await waitFor(() => expect((r.result.current.customers[0] as unknown as Record<string, unknown>).billingCity).toBe('Amsterdam'))
  })

  // Clearing the block is what makes it fall back to the visit address again, so the
  // empty strings must actually travel instead of being dropped as "nothing changed".
  it('sends explicit empty strings when the invoice address is cleared (empty = use the visit address)', () => {
    mockedPatch.mockResolvedValue({})
    const r = harness([customer({ id: 1 })])
    act(() => { r.result.current.record.updateCustomer(1, { billingPoBox: '', billingCity: '' }) })
    expect(mockedPatch).toHaveBeenCalledWith('/customers/1', { billing_po_box: '', billing_city: '' })
  })
})

describe('useCustomerRecord · invoice-address block on the fetched detail', () => {
  it('folds the billing_* columns onto the detail record so the Facturatie tab can read them', async () => {
    mockedGet.mockResolvedValue({ data: { id: 1, name: 'Rivas', billing_po_box: 'Postbus 1234', billing_city: 'Gorinchem' } })
    const r = harness([customer({ id: 1 })])
    act(() => { r.result.current.record.selectCustomer(customer({ id: 1 })) })
    await waitFor(() => expect(r.result.current.record.detail?.id).toBe(1))
    const detail = r.result.current.record.detail as unknown as Record<string, unknown>
    expect(detail.billingPoBox).toBe('Postbus 1234')
    expect(detail.billingCity).toBe('Gorinchem')
    // A column the response does not carry reads as '' — never `undefined` in the form.
    expect(detail.billingStreet).toBe('')
  })
})
