/**
 * FieldInput lookup_select with `legacyValues` (SM-STATUS-LOOKUP-1, batch Y): the sm_candidates status field reads its
 * words from GET /sm_lookups/employee-statuses; a stored batch V alias (all / active / inactive) SHOWS as the word it
 * means (the all-statuses option, or the Shiftmanager word), picking a word writes that word, and the config is never
 * rewritten by the display alone. Real i18n instance (the placeholder label is the assertion); the lookup is mocked.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import i18n from '@/i18n'
import api from '@/lib/api'
import { FieldInput } from './fields'
import smCandidates from '@/modules/sm_candidates'
import type { SchemaField } from '@/modules/types'
import { SM_STATUS_LEGACY_VALUES } from '@/modules/_smStatusAliases'

vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))

// The status field exactly as the registry ships it (the test pins the registry's own legacy map).
const field = (smCandidates.schema as SchemaField[]).find(f => f.key === 'status')!
const lookup = { data: { data: [{ value: 'actief', label: 'Actief' }, { value: 'nietactief', label: 'Niet actief' }, { value: 'intake', label: 'Intake' }] } }
const allLabel = () => i18n.t('fieldPlaceholders.All statuses', { ns: 'workflows' })
// The picker's trigger (a disclosure button; the clear button beside it is not it).
const trigger = () => document.querySelector('button[aria-haspopup="listbox"]') as HTMLButtonElement

describe('FieldInput lookup_select · legacyValues display (sm_candidates status)', () => {
  it('ships the status as a lookup without a default and with the four batch V aliases', () => {
    expect(field.type).toBe('lookup_select')
    expect(field.endpoint).toBe('/sm_lookups/employee-statuses')
    expect(field.default).toBeUndefined()
    expect(field.legacyValues).toBe(SM_STATUS_LEGACY_VALUES)
    expect(Object.keys(SM_STATUS_LEGACY_VALUES)).toHaveLength(4)
  })

  it('shows a stored "active" as the Shiftmanager word and never the raw alias', async () => {
    vi.mocked(api.get).mockResolvedValue(lookup as never)
    render(<FieldInput field={field} value="active" onChange={vi.fn()} />)
    await waitFor(() => expect(trigger()).toHaveTextContent('Actief'))
    expect(trigger()).not.toHaveTextContent('active')
    expect(api.get).toHaveBeenCalledWith('/sm_lookups/employee-statuses')
  })

  it('shows a stored "all" as the all-statuses placeholder, and an empty value the same way', async () => {
    vi.mocked(api.get).mockResolvedValue(lookup as never)
    const { unmount } = render(<FieldInput field={field} value="all" onChange={vi.fn()} />)
    await waitFor(() => expect(trigger()).toHaveTextContent(allLabel()))
    expect(allLabel()).not.toBe('fieldPlaceholders.All statuses')
    unmount()
    render(<FieldInput field={field} value={undefined} onChange={vi.fn()} />)
    await waitFor(() => expect(trigger()).toHaveTextContent(allLabel()))
  })

  it('writes the picked Shiftmanager word, and the display alone never writes anything', async () => {
    vi.mocked(api.get).mockResolvedValue(lookup as never)
    const onChange = vi.fn()
    render(<FieldInput field={field} value="inactive" onChange={onChange} />)
    await waitFor(() => expect(trigger()).toHaveTextContent('Niet actief'))
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.click(trigger())
    fireEvent.click(await screen.findByText('Intake'))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('status', 'intake'))
  })
})
