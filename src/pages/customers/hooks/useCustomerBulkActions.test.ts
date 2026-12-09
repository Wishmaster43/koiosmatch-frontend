/**
 * useCustomerBulkActions — request-asserting coverage for the mutations that
 * previously only had a callback-fired test on CustomersBulkBar.test.jsx (seam
 * audit HIGH-gap, §13: a test that proves a callback fired proves nothing about
 * the actual request). Mirrors the useCandidateBulkActions.test.ts harness
 * (real useState so optimistic patch → reconcile/revert is observable) for
 * bulkGeocode (the flagged gap), bulkSetStatus (the generic bulkMutate
 * optimistic/reconcile path) and bulkArchive (the confirm-gated mutation).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useState, createElement } from 'react'
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useCustomerBulkActions } from './useCustomerBulkActions'
import { useBackofficeCoupleBulk } from '@/hooks/useBackofficeCoupleBulk'
import type { Customer } from '@/types/customer'
import type { Id } from '@/types/common'

// Keep the real unwrap — only the default client is stubbed.
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...actual, default: { get: vi.fn(), post: vi.fn() } }
})
import api from '@/lib/api'

// Spy through to the real shared hook so the wiring args can be asserted.
vi.mock('@/hooks/useBackofficeCoupleBulk', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useBackofficeCoupleBulk')>('@/hooks/useBackofficeCoupleBulk')
  return { ...actual, useBackofficeCoupleBulk: vi.fn(actual.useBackofficeCoupleBulk) }
})

const post = api.post as unknown as ReturnType<typeof vi.fn>
const notify = vi.fn()
const t = ((k: string) => k) as unknown as import('i18next').TFunction
// Minimal status-lookup stand-in: label/color derived from the value.
const statusMeta = (v: string) => ({ label: v === 'actief' ? 'Actief' : v, color: 'slate' })

const customer = (overrides: Partial<Customer> = {}): Customer => ({
  id: 1, name: 'Test customer', status: 'prospect', statusLabel: 'Prospect', statusColor: 'slate',
  owner: '', ownerId: null, ownerInitials: '', ownerColor: null, tags: [],
  ...overrides,
} as Customer)

// Harness: real state, so we can observe optimistic update → reconcile/revert.
// r2-react-query-1: wrapped in a real QueryClientProvider now that bulkMutate
// invalidates the stats query — `queryClient` is returned so a test can spy on
// invalidateQueries directly.
function harness(initial: Customer[]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: queryClient }, children)
  const rendered = renderHook(() => {
    const [customers, setCustomers] = useState<Customer[]>(initial)
    const [total, setTotal] = useState(initial.length)
    const [selectedIds, setSelectedIds] = useState<Set<Id>>(new Set())
    const actions = useCustomerBulkActions({
      customers, setCustomers, setTotal, selectedIds, setSelectedIds, notify, statusMeta, t,
    })
    return { customers, total, selectedIds, setSelectedIds, actions }
  }, { wrapper })
  return Object.assign(rendered, { queryClient })
}
const rowOf = (r: { result: { current: { customers: Customer[] } } }, id: Id) => r.result.current.customers.find(c => c.id === id)

beforeEach(() => { notify.mockClear(); post.mockReset() })

// GEO-REGEOCODE-1 (HIGH-gap): the manual "PDOK opnieuw ophalen" bulk call —
// queued + async (202), no optimistic row patch and no reconcile.
describe('useCustomerBulkActions · bulkGeocode (GEO-REGEOCODE-1)', () => {
  it('POSTs /customers/bulk/geocode with the exact selected customer_ids', async () => {
    post.mockResolvedValue({ status: 202, data: {} })
    const r = harness([customer({ id: 1 }), customer({ id: 2 })])
    act(() => r.result.current.setSelectedIds(new Set([1, 2])))
    act(() => r.result.current.actions.bulkGeocode())
    expect(post).toHaveBeenCalledWith('/customers/bulk/geocode', { customer_ids: [1, 2] })
    await waitFor(() => expect(notify).toHaveBeenCalledWith('success', 'common:geocode.started'))
  })

  it('is a no-op when nothing is selected', () => {
    const r = harness([customer({ id: 1 })])
    act(() => r.result.current.actions.bulkGeocode())
    expect(post).not.toHaveBeenCalled()
  })

  it('shows the generic mutate error toast when the call fails', async () => {
    post.mockRejectedValue(new Error('boom'))
    const r = harness([customer({ id: 1 })])
    act(() => r.result.current.setSelectedIds(new Set([1])))
    act(() => r.result.current.actions.bulkGeocode())
    await waitFor(() => expect(notify).toHaveBeenCalledWith('error', 'bulk.mutateError'))
  })
})

// The generic optimistic bulkMutate path (apply → reconcile on `updated` → revert),
// exercised here through bulkSetStatus.
describe('useCustomerBulkActions · bulkSetStatus (bulkMutate optimistic/reconcile)', () => {
  it('POSTs /customers/bulk/status with the exact body, patches optimistically and reverts rows the server skipped', async () => {
    post.mockResolvedValue({ data: { updated: [1] } })
    const r = harness([customer({ id: 1, status: 'prospect' }), customer({ id: 2, status: 'prospect' })])
    act(() => r.result.current.setSelectedIds(new Set([1, 2])))
    act(() => r.result.current.actions.bulkSetStatus('actief'))
    expect(post).toHaveBeenCalledWith('/customers/bulk/status', { customer_ids: [1, 2], status: 'actief' })
    expect(rowOf(r, 1)?.status).toBe('actief') // optimistic on both
    expect(rowOf(r, 2)?.status).toBe('actief')
    await waitFor(() => expect(notify).toHaveBeenCalledWith('success', 'bulk.statusChanged'))
    expect(rowOf(r, 1)?.status).toBe('actief')   // confirmed → stays
    expect(rowOf(r, 2)?.status).toBe('prospect') // skipped by server → reverted
  })

  it('reverts everything and toasts the generic mutate error when the call fails', async () => {
    post.mockRejectedValue(new Error('boom'))
    const r = harness([customer({ id: 1, status: 'prospect' })])
    act(() => r.result.current.setSelectedIds(new Set([1])))
    act(() => r.result.current.actions.bulkSetStatus('actief'))
    await waitFor(() => expect(notify).toHaveBeenCalledWith('error', 'bulk.mutateError'))
    expect(rowOf(r, 1)?.status).toBe('prospect')
  })
})

// r2-react-query-1: the KPI/donut row (useCustomersData's `['customers', 'stats', …]`
// query) must never go stale after a bulk field mutation — bulkMutate invalidates it
// on success, never on a failed call.
describe('useCustomerBulkActions · stats invalidation after bulkMutate', () => {
  it('invalidates the customers stats query after a successful bulk mutation', async () => {
    post.mockResolvedValue({ data: { updated: [1] } })
    const r = harness([customer({ id: 1, status: 'prospect' })])
    const invalidateSpy = vi.spyOn(r.queryClient, 'invalidateQueries')
    act(() => r.result.current.setSelectedIds(new Set([1])))
    act(() => r.result.current.actions.bulkSetStatus('actief'))
    await waitFor(() => expect(notify).toHaveBeenCalledWith('success', 'bulk.statusChanged'))
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['customers', 'stats'] })
  })

  it('does not invalidate the stats query when the bulk mutation fails', async () => {
    post.mockRejectedValue(new Error('boom'))
    const r = harness([customer({ id: 1, status: 'prospect' })])
    const invalidateSpy = vi.spyOn(r.queryClient, 'invalidateQueries')
    act(() => r.result.current.setSelectedIds(new Set([1])))
    act(() => r.result.current.actions.bulkSetStatus('actief'))
    await waitFor(() => expect(notify).toHaveBeenCalledWith('error', 'bulk.mutateError'))
    expect(invalidateSpy).not.toHaveBeenCalled()
  })
})

// The confirm-gated destructive path: nothing hits the network before the
// staged ConfirmDialog is accepted.
describe('useCustomerBulkActions · bulkArchive', () => {
  it('POSTs /customers/bulk/archive with the exact customer_ids after confirm, removing archived rows', async () => {
    post.mockResolvedValue({ data: { archived: [1] } })
    const r = harness([customer({ id: 1 }), customer({ id: 2 })])
    const invalidateSpy = vi.spyOn(r.queryClient, 'invalidateQueries')
    act(() => r.result.current.setSelectedIds(new Set([1, 2])))
    act(() => r.result.current.actions.bulkArchive())
    expect(post).not.toHaveBeenCalled() // not yet — waiting on confirm
    // Confirm via the staged ConfirmDialog (replaces window.confirm).
    act(() => r.result.current.actions.dialog.props.onConfirm())
    expect(post).toHaveBeenCalledWith('/customers/bulk/archive', { customer_ids: [1, 2] })
    await waitFor(() => expect(notify).toHaveBeenCalledWith('success', 'bulk.archived'))
    // LIVE-DATA-1: a bulk archive refreshes the KPI/stats query.
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['customers', 'stats'] })
    expect(r.result.current.customers).toHaveLength(1)
    expect(r.result.current.total).toBe(1)
  })

  it('does nothing when the confirm dialog is cancelled', () => {
    const r = harness([customer({ id: 1 })])
    act(() => r.result.current.setSelectedIds(new Set([1])))
    act(() => r.result.current.actions.bulkArchive())
    act(() => r.result.current.actions.dialog.props.onCancel())
    expect(post).not.toHaveBeenCalled()
    expect(r.result.current.customers).toHaveLength(1)
  })
})

// SYNC-BULK-1: bulk backoffice coupling — the 3rd of the three linking paths
// (§3B: manual/bulk/workflow). Shares the ONE generic POST /sync/{entity}/bulk
// endpoint (BackofficeSyncController::bulk) the per-record BackofficeLinksTab
// already uses. Queued + async — no optimistic row patch — and the { queued,
// skipped } response must produce an honest partial-result toast, never a bare
// "success" that hides a matrix-blocked or unknown id (§13: assert the exact
// request, not just that a callback fired).
describe('useCustomerBulkActions · bulkCoupleBackoffice (SYNC-BULK-1)', () => {
  it('POSTs /sync/customers/bulk with the exact ids + system, reports the queued count, and clears the selection', async () => {
    post.mockResolvedValue({ data: { queued: [1, 2], skipped: [] } })
    const r = harness([customer({ id: 1 }), customer({ id: 2 })])
    act(() => r.result.current.setSelectedIds(new Set([1, 2])))
    act(() => r.result.current.actions.bulkCoupleBackoffice('helloflex'))
    expect(post).toHaveBeenCalledWith('/sync/customers/bulk', { ids: [1, 2], system: 'helloflex' })
    await waitFor(() => expect(notify).toHaveBeenCalledWith('success', 'bulk.coupleQueued'))
    expect(r.result.current.selectedIds.size).toBe(0)
  })

  it('reports a partial result honestly when the server skips some ids', async () => {
    post.mockResolvedValue({ data: { queued: [1], skipped: [2] } })
    const r = harness([customer({ id: 1 }), customer({ id: 2 })])
    act(() => r.result.current.setSelectedIds(new Set([1, 2])))
    act(() => r.result.current.actions.bulkCoupleBackoffice('shiftmanager'))
    expect(post).toHaveBeenCalledWith('/sync/customers/bulk', { ids: [1, 2], system: 'shiftmanager' })
    await waitFor(() => expect(notify).toHaveBeenCalledWith('warning', 'bulk.coupleQueuedPartial'))
    expect(notify).not.toHaveBeenCalledWith('success', expect.anything())
  })

  it('is a no-op when nothing is selected', () => {
    const r = harness([customer({ id: 1 })])
    act(() => r.result.current.actions.bulkCoupleBackoffice('helloflex'))
    expect(post).not.toHaveBeenCalled()
  })

  it('treats a 404/503 as "not available yet", never a hard error', async () => {
    post.mockRejectedValue({ response: { status: 503 } })
    const r = harness([customer({ id: 1 })])
    act(() => r.result.current.setSelectedIds(new Set([1])))
    act(() => r.result.current.actions.bulkCoupleBackoffice('helloflex'))
    await waitFor(() => expect(notify).toHaveBeenCalledWith('info', 'bulk.coupleUnavailable'))
  })

  it('shows the generic mutate error toast on any other failure', async () => {
    post.mockRejectedValue({ response: { status: 500 } })
    const r = harness([customer({ id: 1 })])
    act(() => r.result.current.setSelectedIds(new Set([1])))
    act(() => r.result.current.actions.bulkCoupleBackoffice('helloflex'))
    await waitFor(() => expect(notify).toHaveBeenCalledWith('error', 'bulk.mutateError'))
  })
})

describe('useCustomerBulkActions · bulkCoupleBackoffice list wiring', () => {
  it('passes the customers list prefix and reads rows from the cached { customers } shape', () => {
    harness([customer()])
    const args = vi.mocked(useBackofficeCoupleBulk).mock.calls.at(-1)![0]
    expect(args.listKeyPrefix).toEqual(['customers'])
    expect(args.rowsOf({ customers: [{ id: 1 }], total: 1 })).toEqual([{ id: 1 }])
    expect(args.rowsOf(undefined)).toEqual([])
  })
})
