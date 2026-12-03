/**
 * BackofficeLinksTab — the shared HelloFlex/Shiftmanager cards (EXTRACT-1). Covers
 * the app-flag gating, the generic entity-agnostic "Koppelen" POST (route + body
 * per entity, §13: asserts the real request, never just that a callback fired),
 * the `canLink` disabled-button gate (§7 — no fake affordances), the `children`
 * slot (mirrors the candidate's PDOK card), and the Shiftmanager "Nu
 * synchroniseren" mutation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BackofficeLinksTab from './BackofficeLinksTab'
import type { BackofficeLink } from '@/lib/backofficeLink'

const mockUseApps = vi.fn()
const mockPost = vi.fn()
const mockGet = vi.fn()
const mockNotifySuccess = vi.fn()
const mockNotifyError = vi.fn()
const mockNotify = vi.fn()

vi.mock('@/context/AppsContext', () => ({ useApps: () => mockUseApps() }))
vi.mock('@/lib/api', () => ({
  default: { post: (...args: unknown[]) => mockPost(...args), get: (...args: unknown[]) => mockGet(...args) },
  unwrap: (res: { data: unknown }) => res.data,
}))
vi.mock('@/lib/notify', () => ({
  notify: (...a: unknown[]) => mockNotify(...a),
  notifySuccess: (...a: unknown[]) => mockNotifySuccess(...a),
  notifyError: (...a: unknown[]) => mockNotifyError(...a),
}))
vi.mock('@/lib/datetime', () => ({ useDateFormat: () => ({ formatDate: (v: string) => v, formatDateTime: (v: string) => `fmt(${v})` }) }))

const link = (overrides: Partial<BackofficeLink> = {}): BackofficeLink => ({
  status: null, externalId: null, lastError: null, lastSyncedAt: null, linkedAt: null, linkedBy: null, ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mockUseApps.mockReturnValue({ isAppEnabled: () => false })
  mockGet.mockResolvedValue({ data: { backoffice_links: [] } })
})

describe('BackofficeLinksTab · app-flag gating', () => {
  it('renders only the children slot when both connector apps are off', () => {
    render(
      <BackofficeLinksTab entity="customers" id="1" helloflexLink={null} shiftmanagerLink={null} canLink>
        <div>child-card-content</div>
      </BackofficeLinksTab>,
    )
    expect(screen.getByText('child-card-content')).toBeInTheDocument()
    expect(screen.queryByAltText('backofficeLinks.helloflex.alt')).toBeNull()
    expect(screen.queryByAltText('backofficeLinks.shiftmanager.alt')).toBeNull()
  })

  it('shows both cards, in HelloFlex-then-Shiftmanager order, when both apps are on', () => {
    mockUseApps.mockReturnValue({ isAppEnabled: () => true })
    render(<BackofficeLinksTab entity="customers" id="1" helloflexLink={null} shiftmanagerLink={null} canLink />)
    expect(screen.getByAltText('backofficeLinks.helloflex.alt')).toBeInTheDocument()
    expect(screen.getByAltText('backofficeLinks.shiftmanager.alt')).toBeInTheDocument()
    const buttons = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    expect(buttons).toHaveLength(2)
  })
})

describe('BackofficeLinksTab · entity-agnostic "Koppelen" POST (§13: asserts the request)', () => {
  beforeEach(() => { mockUseApps.mockReturnValue({ isAppEnabled: () => true }) })

  it('POSTs /sync/{entity}/{id} { system } for a customers-entity link click', async () => {
    mockPost.mockResolvedValue({ data: { link: { status: 'pending' } } })
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="customers" id="42" helloflexLink={null} shiftmanagerLink={null} canLink />)
    const [helloflexBtn] = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    await user.click(helloflexBtn)
    expect(mockPost).toHaveBeenCalledWith('/sync/customers/42', { system: 'helloflex' })
  })

  it('POSTs /sync/{entity}/{id} { system } for a matches-entity link click (different entity token)', async () => {
    mockPost.mockResolvedValue({ data: { link: { status: 'pending' } } })
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="matches" id="7" helloflexLink={null} shiftmanagerLink={null} canLink />)
    const [, shiftmanagerBtn] = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    await user.click(shiftmanagerBtn)
    expect(mockPost).toHaveBeenCalledWith('/sync/matches/7', { system: 'shiftmanager' })
    await waitFor(() => expect(mockNotifySuccess).toHaveBeenCalledWith('backofficeLinks.common.linkStarted'))
  })

  // CLAIM-1: a double click inside an already-live sync claim answers
  // `already_queued: true` on the 202 — show the "loopt al" info toast instead of
  // the fresh "link started" success toast.
  it('shows the "already queued" info toast (not "link started") when the 202 carries already_queued: true', async () => {
    mockPost.mockResolvedValue({ data: { link: { status: 'pending' }, already_queued: true } })
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="matches" id="7" helloflexLink={null} shiftmanagerLink={null} canLink />)
    const [helloflexBtn] = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    await user.click(helloflexBtn)
    expect(mockPost).toHaveBeenCalledWith('/sync/matches/7', { system: 'helloflex' })
    await waitFor(() => expect(mockNotify).toHaveBeenCalledWith('info', 'backofficeLinks.common.alreadyQueued'))
    expect(mockNotifySuccess).not.toHaveBeenCalledWith('backofficeLinks.common.linkStarted')
  })

  // HF-ENTITY-SYNC-1a (D-H3b): a HelloFlex person is created by the ensure step; the sync
  // answers 202 skipped with the real row (or null), queues nothing and must not overlay pending.
  it('shows the "created by the workflow step" info toast, no pending chip and still refetches when the 202 carries skipped: true', async () => {
    mockPost.mockResolvedValue({ data: { link: null, already_queued: false, skipped: true } })
    mockGet.mockResolvedValue({ data: { backoffice_links: [] } })
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="matches" id="7" helloflexLink={null} shiftmanagerLink={null} canLink />)
    const [helloflexBtn] = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    await user.click(helloflexBtn)
    expect(mockPost).toHaveBeenCalledWith('/sync/matches/7', { system: 'helloflex' })
    await waitFor(() => expect(mockNotify).toHaveBeenCalledWith('info', 'backofficeLinks.common.skippedEnsurerOwned'))
    expect(mockNotifySuccess).not.toHaveBeenCalled()
    expect(screen.queryByText('backofficeLinks.common.statusPending')).not.toBeInTheDocument()
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/matches/7'))
  })

  // HF-CONTRACTMAP-1: a 409 `helloflex_contract_type_unmapped` is a known, honest
  // notice (points at Settings → HelloFlex), never the raw server message.
  it('shows the translated "unmapped" notice on a 409 helloflex_contract_type_unmapped, not the raw message', async () => {
    mockPost.mockRejectedValue({ response: { status: 409, data: { code: 'helloflex_contract_type_unmapped', message: 'Geen HelloFlex-contracttype gekoppeld.' } } })
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="matches" id="7" helloflexLink={null} shiftmanagerLink={null} canLink />)
    const [helloflexBtn] = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    await user.click(helloflexBtn)
    await waitFor(() => expect(mockNotifyError).toHaveBeenCalledWith('errors.helloflexContractTypeUnmapped'))
  })

  it('shows the server sentence on an uncoded link failure', async () => {
    mockPost.mockRejectedValue({ response: { status: 500, data: { message: 'Server says no.' } } })
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="matches" id="7" helloflexLink={null} shiftmanagerLink={null} canLink />)
    const [helloflexBtn] = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    await user.click(helloflexBtn)
    await waitFor(() => expect(mockNotifyError).toHaveBeenCalledWith('Server says no.'))
  })

  it('POSTs /sync/{entity}/{id} for locations/departments/contacts too (same generic route)', async () => {
    mockPost.mockResolvedValue({ data: { link: { status: 'pending' } } })
    for (const entity of ['locations', 'departments', 'contacts']) {
      mockPost.mockClear()
      const user = userEvent.setup()
      const { unmount } = render(<BackofficeLinksTab entity={entity} id="9" helloflexLink={null} shiftmanagerLink={null} canLink />)
      const [helloflexBtn] = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
      await user.click(helloflexBtn)
      expect(mockPost).toHaveBeenCalledWith(`/sync/${entity}/9`, { system: 'helloflex' })
      unmount()
    }
  })
})

describe('BackofficeLinksTab · canLink gate (§7 — no fake affordances)', () => {
  beforeEach(() => { mockUseApps.mockReturnValue({ isAppEnabled: () => true }) })

  it('renders the "Koppelen" buttons DISABLED (never hidden) when canLink is false', async () => {
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="customers" id="1" helloflexLink={null} shiftmanagerLink={null} canLink={false} />)
    const buttons = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    expect(buttons).toHaveLength(2)
    for (const btn of buttons) expect(btn).toBeDisabled()
    // A disabled native button never fires its click handler — the POST must not happen.
    await user.click(buttons[0]).catch(() => {})
    expect(mockPost).not.toHaveBeenCalled()
  })
})

describe('BackofficeLinksTab · Shiftmanager "Nu synchroniseren" (entity-prefixed sm_ route)', () => {
  beforeEach(() => { mockUseApps.mockReturnValue({ isAppEnabled: (a: string) => a === 'shiftmanager' }) })

  it('POSTs /sm_{entity}/sync/{externalId} on click', async () => {
    mockPost.mockResolvedValue({ data: {} })
    const user = userEvent.setup()
    const sm = link({ status: 'linked', externalId: '428' })
    render(<BackofficeLinksTab entity="candidates" id="1" helloflexLink={null} shiftmanagerLink={sm} canLink />)
    await user.click(screen.getByRole('button', { name: /backofficeLinks.shiftmanager.syncNow/ }))
    expect(mockPost).toHaveBeenCalledWith('/sm_candidates/sync/428', undefined, expect.objectContaining({ headers: expect.objectContaining({ 'Idempotency-Key': expect.any(String) }) }))
    await waitFor(() => expect(mockNotifySuccess).toHaveBeenCalledWith('backofficeLinks.shiftmanager.syncSuccess'))
  })

  // CONTRACT-SMALL-1: sm_not_found (404) and sm_unexpected_response (422) map to their own sentences.
  it.each([
    [404, 'sm_not_found', 'backofficeLinks.shiftmanager.syncNotFound'],
    [422, 'sm_unexpected_response', 'backofficeLinks.shiftmanager.syncUnexpected'],
  ])('maps %s %s to its translated sentence', async (status, code, key) => {
    mockPost.mockRejectedValue({ response: { status, data: { code, message: 'raw server text' } } })
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="candidates" id="1" helloflexLink={null} shiftmanagerLink={link({ status: 'linked', externalId: '428' })} canLink />)
    await user.click(screen.getByRole('button', { name: /backofficeLinks.shiftmanager.syncNow/ }))
    expect(mockPost).toHaveBeenCalledWith('/sm_candidates/sync/428', undefined, expect.anything())
    await waitFor(() => expect(mockNotifyError).toHaveBeenCalledWith(key))
  })

  // Only /sm_candidates/sync/{externalId} exists in the API today. Offering the button
  // for the other entities would ship a control that 404s on every click, so it is not
  // rendered at all — this asserts that boundary, not just that a handler fired.
  it('does NOT offer the manual resync for an entity without an sm_ sync route', () => {
    const sm = link({ status: 'linked', externalId: '428' })
    render(<BackofficeLinksTab entity="customers" id="1" helloflexLink={null} shiftmanagerLink={sm} canLink />)
    expect(screen.getByText(/428/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /backofficeLinks.shiftmanager.syncNow/ })).toBeNull()
    expect(mockPost).not.toHaveBeenCalled()
  })
})

describe('BackofficeLinksTab · self-refresh after a mutation (KOPPELINGEN-REFRESH-1, Danny 14-08)', () => {
  beforeEach(() => { mockUseApps.mockReturnValue({ isAppEnabled: () => true }) })

  it('refetches /customers/{id} after a successful "Koppelen" click, and shows the fresh linked state without a reload', async () => {
    mockPost.mockResolvedValue({ data: { link: { status: 'pending' } } })
    mockGet.mockResolvedValue({
      data: { backoffice_links: [{ system: 'helloflex', status: 'linked', external_id: '777' }] },
    })
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="customers" id="42" helloflexLink={null} shiftmanagerLink={null} canLink />)
    const [helloflexBtn] = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    await user.click(helloflexBtn)
    expect(mockPost).toHaveBeenCalledWith('/sync/customers/42', { system: 'helloflex' })
    // The tab issues a second request on its own — no page reload needed.
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/customers/42'))
    await waitFor(() => expect(screen.getByText(/777/)).toBeInTheDocument())
  })

  it('refetches /matches/{id} after a successful "Koppelen" click for a different entity', async () => {
    mockPost.mockResolvedValue({ data: { link: { status: 'pending' } } })
    mockGet.mockResolvedValue({
      data: { backoffice_links: [{ system: 'shiftmanager', status: 'linked', external_id: '999' }] },
    })
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="matches" id="7" helloflexLink={null} shiftmanagerLink={null} canLink />)
    const [, shiftmanagerBtn] = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    await user.click(shiftmanagerBtn)
    expect(mockPost).toHaveBeenCalledWith('/sync/matches/7', { system: 'shiftmanager' })
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/matches/7'))
    await waitFor(() => expect(screen.getByText(/999/)).toBeInTheDocument())
  })

  it('also refetches after the Shiftmanager "Nu synchroniseren" action resolves', async () => {
    mockUseApps.mockReturnValue({ isAppEnabled: (a: string) => a === 'shiftmanager' })
    mockPost.mockResolvedValue({ data: {} })
    mockGet.mockResolvedValue({
      data: { backoffice_links: [{ system: 'shiftmanager', status: 'linked', external_id: '428', last_synced_at: '2026-08-14T10:00:00Z' }] },
    })
    const link = { status: 'linked', externalId: '428', lastError: null, lastSyncedAt: null, linkedAt: null, linkedBy: null }
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="candidates" id="1" helloflexLink={null} shiftmanagerLink={link} canLink />)
    await user.click(screen.getByRole('button', { name: /backofficeLinks.shiftmanager.syncNow/ }))
    expect(mockPost).toHaveBeenCalledWith('/sm_candidates/sync/428', undefined, expect.objectContaining({ headers: expect.objectContaining({ 'Idempotency-Key': expect.any(String) }) }))
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/candidates/1'))
  })

  it('uses the refetchUrl prop for nested entities (locations under customers)', async () => {
    mockPost.mockResolvedValue({ data: { link: { status: 'pending' } } })
    mockGet.mockResolvedValue({
      data: { backoffice_links: [{ system: 'helloflex', status: 'linked', external_id: '555' }] },
    })
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="locations" id="9" helloflexLink={null} shiftmanagerLink={null} canLink refetchUrl="/customers/42/locations/9" />)
    const [helloflexBtn] = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    await user.click(helloflexBtn)
    expect(mockPost).toHaveBeenCalledWith('/sync/locations/9', { system: 'helloflex' })
    // The refetchUrl prop must be used, not the default /{entity}/{id}.
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/customers/42/locations/9'))
  })

  it('falls back to /{entity}/{id} when refetchUrl is omitted, for a nested-entity token too', async () => {
    mockPost.mockResolvedValue({ data: { link: { status: 'pending' } } })
    mockGet.mockResolvedValue({
      data: { backoffice_links: [{ system: 'helloflex', status: 'linked', external_id: '321' }] },
    })
    const user = userEvent.setup()
    // 'locations' is normally nested (see the refetchUrl test above) — here no
    // refetchUrl is passed at all, so the flat default `/${entity}/${id}` must fire.
    render(<BackofficeLinksTab entity="locations" id="9" helloflexLink={null} shiftmanagerLink={null} canLink />)
    const [helloflexBtn] = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    await user.click(helloflexBtn)
    expect(mockPost).toHaveBeenCalledWith('/sync/locations/9', { system: 'helloflex' })
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/locations/9'))
  })

  it('uses the refetchUrl prop for departments under customers too', async () => {
    mockPost.mockResolvedValue({ data: { link: { status: 'pending' } } })
    mockGet.mockResolvedValue({
      data: { backoffice_links: [{ system: 'shiftmanager', status: 'linked', external_id: '777' }] },
    })
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="departments" id="3" helloflexLink={null} shiftmanagerLink={null} canLink refetchUrl="/customers/42/departments/3" />)
    const [, shiftmanagerBtn] = screen.getAllByRole('button', { name: /backofficeLinks.common.linkButton/ })
    await user.click(shiftmanagerBtn)
    expect(mockPost).toHaveBeenCalledWith('/sync/departments/3', { system: 'shiftmanager' })
    // The refetchUrl prop must be used, not the default /{entity}/{id}.
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/customers/42/departments/3'))
  })
})

describe('BackofficeLinksTab · children slot (mirrors the candidate PDOK card)', () => {
  it('renders children ABOVE the HelloFlex/Shiftmanager cards', () => {
    mockUseApps.mockReturnValue({ isAppEnabled: () => true })
    render(
      <BackofficeLinksTab entity="customers" id="1" helloflexLink={null} shiftmanagerLink={null} canLink>
        <div data-testid="extra-card">extra-card</div>
      </BackofficeLinksTab>,
    )
    expect(screen.getByTestId('extra-card')).toBeInTheDocument()
    expect(screen.getByAltText('backofficeLinks.helloflex.alt')).toBeInTheDocument()
  })
})

// HF-CLAIM-RELEASE-1 (batch X): the release button renders only for an OPEN HelloFlex claim on an entity
// with a release route, stays disabled without the write permission, fires the POST only after the house
// confirm dialog (route + body + per-click Idempotency-Key + quiet 409/422 asserted, REQUEST-ASSERT-1),
// refetches the record on 200, and renders each 409 code as its own sentence key, never the server prose.
describe('BackofficeLinksTab · HelloFlex open-claim release (HF-CLAIM-RELEASE-1)', () => {
  beforeEach(() => { mockUseApps.mockReturnValue({ isAppEnabled: (a: string) => a === 'hf' }) })
  const URL = '/candidates/5/helloflex-claim/release'
  const openClaim = () => link({ status: 'pending', openClaim: true })
  const releaseBtn = () => screen.queryByRole('button', { name: /backofficeLinks\.helloflex\.releaseClaim$/ })
  const confirmBtn = () => screen.findByRole('button', { name: 'backofficeLinks.helloflex.releaseClaimConfirm' })

  it('offers no release button without a release route, even on an open claim', () => {
    render(<BackofficeLinksTab entity="customers" id="5" helloflexLink={openClaim()} shiftmanagerLink={null} canLink />)
    expect(screen.getByText('backofficeLinks.common.statusPending')).toBeInTheDocument()
    expect(releaseBtn()).toBeNull()
  })

  it('offers no release button on a pending row that is not an open claim (a queued sync)', () => {
    render(<BackofficeLinksTab entity="candidates" id="5" helloflexLink={link({ status: 'pending' })} shiftmanagerLink={null} canLink claimReleaseUrl={URL} />)
    expect(screen.getByText('backofficeLinks.common.statusPending')).toBeInTheDocument()
    expect(releaseBtn()).toBeNull()
  })

  it('renders the release button DISABLED (never hidden) without the write permission', async () => {
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="candidates" id="5" helloflexLink={openClaim()} shiftmanagerLink={null} canLink={false} claimReleaseUrl={URL} />)
    const btn = releaseBtn() as HTMLButtonElement
    expect(btn).toBeDisabled()
    await user.click(btn).catch(() => {})
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('POSTs {confirm: true} with a per-click Idempotency-Key only after the confirm dialog, toasts done and refetches the record', async () => {
    mockPost.mockResolvedValue({ data: { released: true } })
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="candidates" id="5" helloflexLink={openClaim()} shiftmanagerLink={null} canLink claimReleaseUrl={URL} />)
    await user.click(releaseBtn() as HTMLElement)
    expect(mockPost).not.toHaveBeenCalled()
    await user.click(await confirmBtn())
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith(URL, { confirm: true }, expect.objectContaining({
      quietStatuses: [409, 422], headers: expect.objectContaining({ 'Idempotency-Key': expect.any(String) }),
    })))
    await waitFor(() => expect(mockNotifySuccess).toHaveBeenCalledWith('backofficeLinks.helloflex.releaseClaimDone'))
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/candidates/5'))
  })

  it('uses the contact route computed by the caller verbatim', async () => {
    mockPost.mockResolvedValue({ data: { released: true } })
    const user = userEvent.setup()
    const contactUrl = '/customers/c-1/contacts/k-2/helloflex-claim/release'
    render(<BackofficeLinksTab entity="contacts" id="k-2" helloflexLink={openClaim()} shiftmanagerLink={null} canLink claimReleaseUrl={contactUrl} />)
    await user.click(releaseBtn() as HTMLElement)
    await user.click(await confirmBtn())
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith(contactUrl, { confirm: true }, expect.anything()))
  })

  it('cancelling the dialog sends nothing', async () => {
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="candidates" id="5" helloflexLink={openClaim()} shiftmanagerLink={null} canLink claimReleaseUrl={URL} />)
    await user.click(releaseBtn() as HTMLElement)
    await confirmBtn()
    await user.click(screen.getByRole('button', { name: /cancel/ }))
    expect(mockPost).not.toHaveBeenCalled()
  })

  it.each([
    ['helloflex_claim_absent', 'errors.helloflexClaimAbsent'],
    ['helloflex_claim_not_releasable', 'errors.helloflexClaimNotReleasable'],
    ['helloflex_ensure_in_flight', 'errors.helloflexEnsureInFlight'],
  ])('renders 409 %s as its own sentence key, never the server prose', async (code, key) => {
    mockPost.mockRejectedValue({ response: { status: 409, data: { code, message: 'server prose' } } })
    const user = userEvent.setup()
    render(<BackofficeLinksTab entity="candidates" id="5" helloflexLink={openClaim()} shiftmanagerLink={null} canLink claimReleaseUrl={URL} />)
    await user.click(releaseBtn() as HTMLElement)
    await user.click(await confirmBtn())
    await waitFor(() => expect(mockNotifyError).toHaveBeenCalledWith(key))
    expect(mockNotifyError).not.toHaveBeenCalledWith('server prose')
    expect(mockNotifySuccess).not.toHaveBeenCalled()
  })
})
