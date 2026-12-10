/**
 * IntegrationsTab — module/app visibility gating (PDOK always, HelloFlex/Shiftmanager
 * OR-gated), the honest not-linked/pending/failed/linked states (KOPPELINGEN-META-1),
 * the shared "Koppelen" POST both systems fire, and the Shiftmanager "Nu synchroniseren"
 * mutation (§13: asserts the real POST route/body, never just that a callback fired).
 */
import { StrictMode } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import IntegrationsTab from './IntegrationsTab'
import type { Candidate, CandidateBackofficeLink } from '@/types/candidate'

const mockUseAuth = vi.fn()
const mockUseApps = vi.fn()
const mockPost = vi.fn()
const mockGet = vi.fn()
const mockNotifySuccess = vi.fn()
const mockNotifyError = vi.fn()

vi.mock('@/context/AuthContext', () => ({ useAuth: () => mockUseAuth() }))
vi.mock('@/context/AppsContext', () => ({ useApps: () => mockUseApps() }))
// Keep the real `unwrap` helper (a pure function) — only post/get are stubbed,
// so the PDOK poll (CAND-PDOK-GEOCODE-FE-1) reads its response the real way.
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  default: { post: (...args: unknown[]) => mockPost(...args), get: (...args: unknown[]) => mockGet(...args) },
}))
vi.mock('@/lib/notify', () => ({ notifySuccess: (...a: unknown[]) => mockNotifySuccess(...a), notifyError: (...a: unknown[]) => mockNotifyError(...a) }))
vi.mock('@/lib/datetime', () => ({ useDateFormat: () => ({ formatDate: (v: string) => v, formatDateTime: (v: string) => `fmt(${v})` }) }))

// Base candidate — no module/app enabled, no coordinates, no backoffice links,
// no geocode provenance block.
const baseCandidate = (overrides: Partial<Candidate> = {}): Candidate =>
  ({ id: 1, lat: null, lng: null, shiftmanagerLink: null, helloflexLink: null, geocode: null, ...overrides } as unknown as Candidate)

const link = (overrides: Partial<CandidateBackofficeLink> = {}): CandidateBackofficeLink => ({
  status: null, externalId: null, lastError: null, lastSyncedAt: null, linkedAt: null, linkedBy: null, ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mockUseAuth.mockReturnValue({ hasModule: () => false })
  mockUseApps.mockReturnValue({ isAppEnabled: () => false })
})
// Always restore real timers — the PDOK refresh test below runs with fake ones
// so its background poll loop never leaks a pending real setTimeout past the test.
afterEach(() => { vi.useRealTimers() })

describe('IntegrationsTab · Stadia Maps geocode card (always visible)', () => {
  it('shows the "not geocoded" fallback when lat/lng are null', () => {
    render(<IntegrationsTab c={baseCandidate()} />)
    expect(screen.getByText('backofficeLinks.geocode.notGeocoded')).toBeInTheDocument()
  })

  it('shows the "linked" chip + coordinates once lat/lng are known', () => {
    render(<IntegrationsTab c={baseCandidate({ lat: 52.3676, lng: 4.9041 })} />)
    expect(screen.getByText('backofficeLinks.geocode.linked')).toBeInTheDocument()
    expect(screen.getByText('52.36760, 4.90410')).toBeInTheDocument()
  })

  it('renders even when no module/app is enabled', () => {
    render(<IntegrationsTab c={baseCandidate()} />)
    // The card carries a vector mark now (no logo image): assert the card's name instead.
    expect(screen.getAllByText('backofficeLinks.geocode.name').length).toBeGreaterThan(0)
  })
})

// CAND-PDOK-GEOCODE-META-1: when/by whom the last geocode was requested, and
// when the coordinates were last written — a muted line under the coords/status.
describe('IntegrationsTab · geocode provenance (CAND-PDOK-GEOCODE-META-1)', () => {
  it('shows "updated · requested by" once coordinates were written and a requester is known', () => {
    const c = baseCandidate({ lat: 52.3676, lng: 4.9041, geocode: { requestedAt: '2026-07-20T08:00:00Z', requestedBy: 'Bente de Jong', updatedAt: '2026-07-20T08:00:05Z' } })
    render(<IntegrationsTab c={c} />)
    expect(screen.getByText('backofficeLinks.geocode.updatedAtBy')).toBeInTheDocument()
  })

  it('shows the requester-less "updated" line when updatedAt is stamped without a requester (automatic address path)', () => {
    const c = baseCandidate({ lat: 52.3676, lng: 4.9041, geocode: { requestedAt: null, requestedBy: null, updatedAt: '2026-07-20T08:00:05Z' } })
    render(<IntegrationsTab c={c} />)
    expect(screen.getByText('backofficeLinks.geocode.updatedAt')).toBeInTheDocument()
    expect(screen.queryByText('backofficeLinks.geocode.updatedAtBy')).toBeNull()
  })

  it('shows "requested by" while a manual request is still queued (no updatedAt yet)', () => {
    const c = baseCandidate({ geocode: { requestedAt: '2026-07-20T08:00:00Z', requestedBy: 'Bente de Jong', updatedAt: null } })
    render(<IntegrationsTab c={c} />)
    expect(screen.getByText('backofficeLinks.geocode.requestedAtBy')).toBeInTheDocument()
  })

  it('shows no provenance line when the block is entirely absent', () => {
    render(<IntegrationsTab c={baseCandidate()} />)
    expect(screen.queryByText('backofficeLinks.geocode.updatedAtBy')).toBeNull()
    expect(screen.queryByText('backofficeLinks.geocode.updatedAt')).toBeNull()
    expect(screen.queryByText('backofficeLinks.geocode.requestedAtBy')).toBeNull()
  })
})

describe('IntegrationsTab · PDOK manual "Bijwerken" (CAND-PDOK-GEOCODE-FE-1, candidates.update-gated)', () => {
  it('does not render the "Bijwerken" button without candidates.update permission', () => {
    render(<IntegrationsTab c={baseCandidate()} />)
    expect(screen.queryByRole('button', { name: /backofficeLinks.geocode.refresh/ })).toBeNull()
  })

  it('POSTs /candidates/{id}/geocode on click, shows the "started" toast, and polls quietly for new coordinates', async () => {
    vi.useFakeTimers()
    mockUseAuth.mockReturnValue({ hasModule: () => false, hasPermission: (p: string) => p === 'candidates.update' })
    mockPost.mockResolvedValue({})
    // The poll after the POST never finds new coordinates in this test — mocked
    // (fake timers) so the background loop resolves inside the test instead of
    // leaking a real, unresolved network call.
    mockGet.mockResolvedValue({ data: { lat: null, lng: null } })
    render(<IntegrationsTab c={baseCandidate()} />)
    const button = screen.getByRole('button', { name: /backofficeLinks.geocode.refresh/ })
    fireEvent.click(button)
    // advanceTimersByTimeAsync drains microtasks between each timer tick, so both
    // the POST's .then chain and every setTimeout-based poll step settle here —
    // covers the POST resolution plus all 5 poll ticks (~10s) in one go.
    await act(async () => { await vi.advanceTimersByTimeAsync(11000) })
    expect(mockPost).toHaveBeenCalledWith('/candidates/1/geocode', undefined, expect.objectContaining({
      headers: expect.objectContaining({ 'Idempotency-Key': expect.any(String) }),
    }))
    expect(mockNotifySuccess).toHaveBeenCalledWith('backofficeLinks.geocode.refreshStarted')
    expect(mockGet).toHaveBeenCalledWith('/candidates/1')
  })

  // PDOK-REFRESH-3 regression (Danny 22-07 "moet nog steeds CMD+R"): StrictMode runs
  // effects setup → cleanup → setup in dev; the old cleanup-only mountedRef effect left
  // the ref permanently false after the simulated remount, so every poll tick bailed and
  // the panel never updated in place. This renders under REAL StrictMode and proves the
  // poll completes: fresh coords + a bumped updated_at must reach onUpdate (the record merge).
  it('still polls and merges fresh data under StrictMode (dev double-mount)', async () => {
    vi.useFakeTimers()
    mockUseAuth.mockReturnValue({ hasModule: () => false, hasPermission: (p: string) => p === 'candidates.update' })
    mockPost.mockResolvedValue({})
    mockGet.mockResolvedValue({ data: {
      lat: '51.92115', lng: '5.84185',
      geocode: { requested_at: '2026-07-22T22:48:00Z', requested_by: 'Danny', updated_at: '2026-07-22T22:48:05Z' },
    } })
    const onUpdate = vi.fn()
    render(<StrictMode><IntegrationsTab c={baseCandidate()} onUpdate={onUpdate} /></StrictMode>)
    fireEvent.click(screen.getByRole('button', { name: /backofficeLinks.geocode.refresh/ }))
    await act(async () => { await vi.advanceTimersByTimeAsync(11000) })
    // The poll survived the double-mount: fresh (string-)coords coerced + provenance merged up.
    expect(onUpdate).toHaveBeenCalledWith(1, {
      lat: 51.92115, lng: 5.84185,
      geocode: { requestedAt: '2026-07-22T22:48:00Z', requestedBy: 'Danny', updatedAt: '2026-07-22T22:48:05Z' },
    })
  })

  it('shows an error toast when the geocode POST fails, without crashing', async () => {
    mockUseAuth.mockReturnValue({ hasModule: () => false, hasPermission: (p: string) => p === 'candidates.update' })
    mockPost.mockRejectedValue({ response: { data: { message: 'Geen rechten' } } })
    render(<IntegrationsTab c={baseCandidate()} />)
    const button = screen.getByRole('button', { name: /backofficeLinks.geocode.refresh/ })
    fireEvent.click(button)
    await waitFor(() => expect(mockNotifyError).toHaveBeenCalledWith('Geen rechten'))
    // No poll on failure — the button is clickable again right away.
    expect(mockGet).not.toHaveBeenCalled()
  })
})

describe('IntegrationsTab · HelloFlex card visibility (CONNECTOR APP ONLY — Danny 23-07)', () => {
  it('stays hidden when the app flag is off', () => {
    render(<IntegrationsTab c={baseCandidate()} />)
    expect(screen.queryByAltText('backofficeLinks.helloflex.alt')).toBeNull()
  })

  it('stays hidden on the REPORTS module alone — rapporten is anders dan een koppeling', () => {
    // GATING-MATRIX: the hf module is the read/reports side; it must NOT reveal
    // the koppel-card (Yesway: hf module on, hf app off → no HelloFlex card).
    mockUseAuth.mockReturnValue({ hasModule: (m: string) => m === 'hf' })
    render(<IntegrationsTab c={baseCandidate()} />)
    expect(screen.queryByAltText('backofficeLinks.helloflex.alt')).toBeNull()
  })

  it('shows via the app/koppeling flag, with a "Koppelen" button when not linked', () => {
    // APPS-HF-SLUG-1: the connector flag is the backend's 'hf' slug (the sync
    // endpoint's { system: 'helloflex' } below is a different, unchanged contract).
    mockUseApps.mockReturnValue({ isAppEnabled: (a: string) => a === 'hf' })
    render(<IntegrationsTab c={baseCandidate()} />)
    expect(screen.getByAltText('backofficeLinks.helloflex.alt')).toBeInTheDocument()
    expect(screen.getByText('backofficeLinks.helloflex.notLinked')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /backofficeLinks.common.linkButton/ })).toBeInTheDocument()
  })
})

describe('IntegrationsTab · Shiftmanager card visibility (CONNECTOR APP ONLY — Danny 23-07)', () => {
  it('stays hidden when the app flag is off', () => {
    render(<IntegrationsTab c={baseCandidate()} />)
    expect(screen.queryByAltText('backofficeLinks.shiftmanager.alt')).toBeNull()
  })

  it('stays hidden on the REPORTS module alone', () => {
    mockUseAuth.mockReturnValue({ hasModule: (m: string) => m === 'sm' })
    render(<IntegrationsTab c={baseCandidate()} />)
    expect(screen.queryByAltText('backofficeLinks.shiftmanager.alt')).toBeNull()
  })

  it('shows via the app/koppeling flag', () => {
    mockUseApps.mockReturnValue({ isAppEnabled: (a: string) => a === 'shiftmanager' })
    render(<IntegrationsTab c={baseCandidate()} />)
    expect(screen.getByAltText('backofficeLinks.shiftmanager.alt')).toBeInTheDocument()
  })
})

describe('IntegrationsTab · not-linked state — real "Koppelen" button, never auto-fires', () => {
  beforeEach(() => {
    // Both connector apps on — the koppel-cards gate on the APP, never the module.
    mockUseApps.mockReturnValue({ isAppEnabled: () => true })
    // …and on candidates.update, exactly like the other five entities gate on their own
    // write permission (28-07). Without it the button is correctly disabled, which the
    // dedicated test below asserts.
    mockUseAuth.mockReturnValue({ hasModule: () => false, hasPermission: (p: string) => p === 'candidates.update' })
  })

  it('disables Koppelen for a user without candidates.update, and never fires', async () => {
    mockUseAuth.mockReturnValue({ hasModule: () => false, hasPermission: () => false })
    render(<IntegrationsTab c={baseCandidate()} />)
    const buttons = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    expect(buttons.length).toBeGreaterThan(0)
    buttons.forEach(b => expect(b).toBeDisabled())
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('shows a "Koppelen" button for both systems and never calls the API on mount', () => {
    render(<IntegrationsTab c={baseCandidate()} />)
    expect(screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })).toHaveLength(2)
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('POSTs /sync/candidates/{id} { system: "shiftmanager" } only on click', async () => {
    mockPost.mockResolvedValue({ data: { link: { system: 'shiftmanager', status: 'pending' } } })
    const user = userEvent.setup()
    render(<IntegrationsTab c={baseCandidate()} />)
    const buttons = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    // Shiftmanager card is the second SectionCard rendered (HelloFlex first).
    await user.click(buttons[1])
    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(mockPost).toHaveBeenCalledWith('/sync/candidates/1', { system: 'shiftmanager' })
    await waitFor(() => expect(mockNotifySuccess).toHaveBeenCalledWith('backofficeLinks.common.linkStarted'))
    // Optimistic overlay: the card now reads "pending", not "not linked" anymore.
    expect(screen.getByText('backofficeLinks.common.statusPending')).toBeInTheDocument()
  })

  it('POSTs { system: "helloflex" } for the HelloFlex card', async () => {
    mockPost.mockResolvedValue({ data: { link: { system: 'helloflex', status: 'pending' } } })
    const user = userEvent.setup()
    render(<IntegrationsTab c={baseCandidate()} />)
    const buttons = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    await user.click(buttons[0])
    expect(mockPost).toHaveBeenCalledWith('/sync/candidates/1', { system: 'helloflex' })
  })

  it('shows an error toast when the link POST fails, without crashing', async () => {
    mockPost.mockRejectedValue({ response: { data: { message: 'Geen rechten' } } })
    const user = userEvent.setup()
    render(<IntegrationsTab c={baseCandidate()} />)
    const buttons = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    await user.click(buttons[1])
    await waitFor(() => expect(mockNotifyError).toHaveBeenCalledWith('Geen rechten'))
  })
})

describe('IntegrationsTab · failed state (KOPPELINGEN-META-1 last_error)', () => {
  it('shows the failed chip, the last_error reason and a retry button', () => {
    mockUseApps.mockReturnValue({ isAppEnabled: (a: string) => a === 'hf' })
    const c = baseCandidate({ helloflexLink: link({ status: 'failed', lastError: 'HelloFlex-credentials ontbreken (Settings → Integraties)' }) })
    render(<IntegrationsTab c={c} />)
    expect(screen.getByText('backofficeLinks.common.statusFailed')).toBeInTheDocument()
    expect(screen.getByText('HelloFlex-credentials ontbreken (Settings → Integraties)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /backofficeLinks.common.retry/ })).toBeInTheDocument()
  })
})

describe('IntegrationsTab · Shiftmanager linked state (who/when + manual sync)', () => {
  beforeEach(() => {
    mockUseApps.mockReturnValue({ isAppEnabled: (a: string) => a === 'shiftmanager' })
  })

  const linkedCandidate = () => baseCandidate({
    shiftmanagerLink: link({
      status: 'linked', externalId: '428', lastSyncedAt: '2026-07-18T09:00:00Z',
      linkedAt: '2026-07-10T08:00:00Z', linkedBy: { id: 7, name: 'Bente de Jong' },
    }),
  })

  it('shows the external id, "Gekoppeld door … op …", the last-synced date and a sync button', () => {
    render(<IntegrationsTab c={linkedCandidate()} />)
    expect(screen.getByText(/428/)).toBeInTheDocument()
    expect(screen.getByText('backofficeLinks.common.linkedByOn')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /backofficeLinks.shiftmanager.syncNow/ })).toBeInTheDocument()
    expect(screen.getByText('backofficeLinks.shiftmanager.lastSynced')).toBeInTheDocument()
    // The generic "Koppelen" button never shows once truly linked.
    expect(screen.queryByRole('button', { name: /backofficeLinks.common.linkButton/ })).toBeNull()
  })

  it('calls POST /sm_candidates/sync/{externalId} on click and shows a success toast', async () => {
    mockPost.mockResolvedValue({ data: {} })
    const user = userEvent.setup()
    render(<IntegrationsTab c={linkedCandidate()} />)
    await user.click(screen.getByRole('button', { name: /backofficeLinks.shiftmanager.syncNow/ }))
    // Assert the REQUEST itself (§13) — route + no accidental body — not just that
    // a callback fired.
    expect(mockPost).toHaveBeenCalledWith('/sm_candidates/sync/428', undefined, expect.objectContaining({ headers: expect.objectContaining({ 'Idempotency-Key': expect.any(String) }) }))
    await waitFor(() => expect(mockNotifySuccess).toHaveBeenCalledWith('backofficeLinks.shiftmanager.syncSuccess'))
  })

  it('shows an error toast when the sync call fails', async () => {
    mockPost.mockRejectedValue({ response: { data: { message: 'Niet gevonden' } } })
    const user = userEvent.setup()
    render(<IntegrationsTab c={linkedCandidate()} />)
    await user.click(screen.getByRole('button', { name: /backofficeLinks.shiftmanager.syncNow/ }))
    await waitFor(() => expect(mockNotifyError).toHaveBeenCalledWith('Niet gevonden'))
  })
})
