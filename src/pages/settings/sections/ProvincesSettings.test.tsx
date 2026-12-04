/**
 * ProvincesSettings — covers the country-scoped fetch (GET ?country=NL), the
 * add flow POSTing the selected country, and the 409-keeps-row-in-use delete
 * guard (mirrors AppointmentLocationSettings/MatchTemplatesSettings).
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '@/i18n'
import apiClient from '@/lib/api'
import { invalidateCachedLookup } from '@/lib/useCachedLookup'
import ProvincesSettings from './ProvincesSettings'

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual('@/lib/api')
  return { ...actual, default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }
})
vi.mock('@/lib/useCachedLookup', async orig => ({ ...(await orig<typeof import('@/lib/useCachedLookup')>()), invalidateCachedLookup: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }))

// The mocked axios instance, typed as its four mocked methods (established pattern).
const api = apiClient as unknown as { get: ReturnType<typeof vi.fn>; post: ReturnType<typeof vi.fn>; put: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> }

// Resolve the active locale's own copy so assertions never guess/hardcode a language.
const st = (key: string, opts?: Record<string, unknown>) => i18n.t(key, { ns: 'settings', ...opts })
// Same, for the shared ConfirmDialog's own labels (common namespace).
const ct = (key: string, opts?: Record<string, unknown>) => i18n.t(key, { ns: 'common', ...opts })

// A fixture province row, overridable per test.
interface ProvinceFixture { id: string; country: string; name: string; position: number; active: boolean; in_use: boolean; color?: string; icon?: string; code?: string }
const province = (over: Partial<ProvinceFixture> = {}): ProvinceFixture => ({ id: 'p1', country: 'NL', name: 'Utrecht', position: 0, active: true, in_use: false, ...over })

afterEach(() => vi.clearAllMocks())

describe('ProvincesSettings', () => {
  it('loads the default NL country and renders its provinces', async () => {
    api.get.mockResolvedValue({ data: [province()] })
    render(<ProvincesSettings />)

    await screen.findByText('Utrecht')
    expect(api.get).toHaveBeenCalledWith('/provinces', { params: { country: 'NL' } })
  })

  it('shows the error state with a retry that re-fetches', async () => {
    api.get.mockRejectedValueOnce(new Error('network down'))
    render(<ProvincesSettings />)

    await screen.findByText(st('provinces.loadError'))
    api.get.mockResolvedValueOnce({ data: [province()] })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: st('provinces.retry') }))

    await screen.findByText('Utrecht')
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('shows the empty state for a country with no seeded provinces', async () => {
    api.get.mockResolvedValue({ data: [] })
    render(<ProvincesSettings />)

    await screen.findByText(st('provinces.empty'))
  })

  // DROPDOWN-CLEAR-1 opt-out: the country picker holds a picked country and offers no clear control.
  it('renders the country picker without a clear button', async () => {
    api.get.mockResolvedValue({ data: [] })
    render(<ProvincesSettings />)

    await screen.findByText(st('provinces.empty'))
    expect(screen.queryByRole('button', { name: ct('clear') })).not.toBeInTheDocument()
  })

  it('adding a province POSTs the selected country with the typed name', async () => {
    api.get.mockResolvedValue({ data: [] })
    api.post.mockResolvedValue({ data: province({ id: 'p2', name: 'Zuid-Holland' }) })
    const user = userEvent.setup()
    render(<ProvincesSettings />)

    await screen.findByText(st('provinces.empty'))
    await user.click(screen.getByRole('button', { name: st('provinces.add') }))
    await user.type(screen.getByLabelText(st('statusList.nameLabel')), 'Zuid-Holland')
    await user.click(screen.getByRole('button', { name: st('statusList.addBtn') }))

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/provinces', { country: 'NL', name: 'Zuid-Holland' }))
    expect(await screen.findByText('Zuid-Holland')).toBeInTheDocument()
  })

  // HUISSTIJL herhaal-audit r6 (aria-label regression): the delete icon Button
  // must expose an accessible name in its non-in-use state — a name derived
  // only from a conditional `title` (undefined when not in_use) would leave
  // the control unlabelled for assistive tech and fail the Button iconOnly
  // discriminated-union flip that requires aria-label on every iconOnly Button.
  it('exposes an accessible name on the not-in-use delete button', async () => {
    api.get.mockResolvedValue({ data: [province()] })
    render(<ProvincesSettings />)

    await screen.findByText('Utrecht')
    expect(screen.getByRole('button', { name: ct('delete') })).toBeInTheDocument()
  })

  it('a 409 on delete keeps the row and flags it in-use instead of removing it', async () => {
    api.get.mockResolvedValue({ data: [province()] })
    api.delete.mockRejectedValue({ response: { status: 409 } })
    const user = userEvent.setup()
    render(<ProvincesSettings />)

    await screen.findByText('Utrecht')
    // Row layout is [name, edit, delete] — delete is reliably the last button.
    const row = screen.getByText('Utrecht').closest('div')!
    const rowButtons = row.querySelectorAll('button')
    await user.click(rowButtons[rowButtons.length - 1])
    // Confirm the delete via the shared ConfirmDialog.
    await user.click(await screen.findByRole('button', { name: ct('confirm') }))

    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/provinces/p1'))
    expect(screen.getByText('Utrecht')).toBeInTheDocument()
  })
})

// LOOKUP-CODES-1 (13-09): a province row without a shipped flag carries the shared
// icon-and-colour mark (LOOKUP-ONE-ELEMENT-1: one glyph per row, so a flagged row
// shows the flag alone); the mark's popover PUTs {icon}/{color} on the province.
describe('ProvincesSettings — icon/colour mark (LOOKUP-CODES-1)', () => {
  it('renders the mark and PATCHes {icon} on the province endpoint when an icon is picked', async () => {
    api.get.mockResolvedValue({ data: [province({ color: 'var(--color-primary)', icon: 'globe' })] })
    api.put.mockResolvedValue({ data: {} })
    render(<ProvincesSettings />)

    await screen.findByText('Utrecht')
    const mark = screen.getByRole('button', { name: st('statusList.valueMark', { label: 'Utrecht' }) })
    const user = userEvent.setup()
    await user.click(mark)
    const iconOption = await screen.findByRole('menuitem', { name: `${st('documentTypes.icon')}: tag` })
    await user.click(iconOption)

    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/provinces/p1', { name: 'Utrecht', icon: 'tag' }))
    // LIVE-DATA-1: the cached /provinces lookup is invalidated after the PUT resolves.
    await waitFor(() => expect(invalidateCachedLookup).toHaveBeenCalledWith('/provinces'))
  })
})

// Row 84 (Danny 13-09): a province with a BE-served ISO 3166-2 code wears its flag before the
// name; a row without a code shows no flag at all (never a guessed one).
describe('ProvincesSettings — province flag (row 84)', () => {
  it('renders the shipped flag for a coded row and nothing for an uncoded row', async () => {
    api.get.mockResolvedValue({ data: [province({ id: 'p1', name: 'Zuid-Holland', code: 'NL-ZH' }), province({ id: 'p2', name: 'Onbekend', position: 1 })] })
    render(<ProvincesSettings />)
    const flag = await screen.findByTestId('province-flag-NL-ZH')
    expect(flag).toHaveAttribute('src', '/flags/provinces/NL-ZH.svg')
    expect(screen.queryAllByTestId(/^province-flag-/)).toHaveLength(1)
  })

  // LOOKUP-ONE-ELEMENT-1 (Danny 09-09, "Een vlag en een icon overkill"): the icon/colour
  // mark and the flag never both render on the same row — BE dacba999 measured every
  // NL province carrying a code, so this is the real seeded case, not an edge case.
  it('a coded row shows only the flag, never the icon/colour mark alongside it', async () => {
    api.get.mockResolvedValue({ data: [province({ id: 'p1', name: 'Zuid-Holland', code: 'NL-ZH' })] })
    render(<ProvincesSettings />)

    await screen.findByTestId('province-flag-NL-ZH')
    expect(screen.queryByRole('button', { name: st('statusList.valueMark', { label: 'Zuid-Holland' }) })).not.toBeInTheDocument()
  })
})
