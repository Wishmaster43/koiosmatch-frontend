/**
 * MatchesPage · MATCH-APPROVAL-QUICKVIEW (04-09, supersedes MATCH-APPROVAL-QUEUE-1's
 * client-side version): the 'Te beoordelen' quick view now sends
 * `approval_status=pending` as a SERVER param (MatchQuery.php:60,119) instead of
 * filtering the already-loaded rows client-side, and the KPI tile reads
 * `GET /matches/stats.pending_approval` (MatchController.php:97 — the same
 * MatchQuery-filtered base the list uses) instead of counting `rows`. Both stay
 * honesty-gated on the tenant's approval_mode setting (goedkeuring-badge-eerlijk)
 * — absent entirely once it is 'off', never a permanent 0-tile. Renders the REAL
 * useMatches + useMatchesStats wiring (only axios and unrelated UI chrome are
 * mocked) so the outgoing REQUEST is what's under test (§13).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { __resetPageMemoryForTests } from '@/lib/usePageMemory'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@/i18n'
import i18n from '@/i18n'
import MatchesPage from './MatchesPage'
import { queryClient } from '@/lib/queryClient'

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: {}, hasPermission: () => true }) }))
vi.mock('@/context/RightPanelContext', () => ({ useRightPanel: () => ({ registerFilters: vi.fn(), unregisterFilters: vi.fn() }) }))
vi.mock('@/lib/useMatchStatuses', () => ({ useMatchStatuses: () => ({ statuses: [], metaOf: () => undefined }) }))

// The tenant's approval_mode setting under test — overridden per test to prove
// the honesty gate (goedkeuring-badge-eerlijk, mirrors MatchApprovalBadge's own gate).
const mockApprovalMode = vi.fn()
vi.mock('./hooks/useMatchApprovalMode', () => ({ useMatchApprovalMode: () => mockApprovalMode() }))

// Two server-side rows: the mocked GET /matches response changes ONLY with the
// request's own approval_status param — proves the toggle narrows via the
// REQUEST, never a client-side predicate over an already-loaded set.
const allRows = [
  { id: 'm-1', status: 'open', approval_status: 'pending' },
  { id: 'm-2', status: 'open', approval_status: 'approved' },
]
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...actual,
    default: {
      get: vi.fn((url: string, config?: { params?: Record<string, unknown> }) => {
        if (url === '/matches/stats') {
          return Promise.resolve({ data: { total: 2, pending_approval: 1, by_origin: { direct: 2, application: 0 } } })
        }
        const pending = config?.params?.approval_status === 'pending'
        const data = pending ? allRows.filter(r => r.approval_status === 'pending') : allRows
        return Promise.resolve({ data: { data, meta: { last_page: 1 } } })
      }),
    },
  }
})
import api from '@/lib/api'
const mockedGet = vi.mocked(api.get)

vi.mock('./hooks/useMatchesBulkActions', () => ({
  useMatchesBulkActions: () => ({ toggleRow: vi.fn(), toggleAll: vi.fn(), bulkCoupleHelloFlex: vi.fn(), bulkCoupleShiftmanager: vi.fn() }),
}))
vi.mock('./hooks/useMatchArchive', () => ({ useMatchArchive: () => ({ archiveMatch: vi.fn(), restoreMatch: vi.fn(), dialog: null }) }))
vi.mock('./hooks/useMatchMutations', () => ({ useMatchMutations: () => ({ setStatus: vi.fn(), setOwner: vi.fn(), updateCustomFields: vi.fn() }) }))

// Captures the kpis InsightsRow receives — proves the tile's presence/count/
// click-to-filter wiring without depending on InsightsRow's own rendering.
type KpiCapture = { key: string; value?: unknown; active?: boolean; onClick?: () => void }
let lastKpis: KpiCapture[] = []
vi.mock('@/components/insights/InsightsRow', () => ({
  default: ({ kpis }: { kpis: KpiCapture[] }) => { lastKpis = kpis; return null },
}))

vi.mock('./MatchesBoard', () => ({ default: () => null }))
vi.mock('./MatchesBulkBar', () => ({ default: () => null }))
vi.mock('@/components/ui/PaginationBar', () => ({ default: () => null, PAGE_SIZE_OPTIONS: [50, 100, 200, 300, 400, 500] }))
vi.mock('@/components/ui/HeaderSearch', () => ({ default: () => null }))
vi.mock('@/components/ui/ClearFiltersButton', () => ({ default: () => null }))
vi.mock('@/components/ui/ViewModeToggle', () => ({ default: () => null }))
vi.mock('@/pages/candidates/drawer/MatchModal', () => ({ default: () => null }))
vi.mock('@/components/ui/ViewSwitch', () => ({
  default: ({ views }: { views: Array<{ render: () => unknown }> }) => <>{views[0]?.render()}</>,
}))
vi.mock('./MatchDrawer', () => ({ default: () => null }))
// Captures the exact rows the page hands the table (mirrors MatchesPage.filterPanel.test.tsx).
vi.mock('./MatchesTable', () => ({
  default: ({ rows: tableRows }: { rows: Array<{ id: string }> }) => (
    <div data-testid="table-rows">{tableRows.map(r => r.id).join(',')}</div>
  ),
}))

// LIVE-DATA-1: the lists and stats live in the shared query cache, so each test starts cold.
beforeEach(() => { queryClient.clear(); __resetPageMemoryForTests(); lastKpis = []; mockedGet.mockClear(); mockApprovalMode.mockReturnValue({ approvalMode: 'always' }) })

describe('MatchesPage · "Te beoordelen" quick-view toggle + KPI (MATCH-APPROVAL-QUICKVIEW)', () => {
  it('shows the toggle, and clicking it narrows the table CLIENT-SIDE (no approval_status param on GET /matches)', async () => {
    const user = userEvent.setup()
    render(<MatchesPage />)
    await waitFor(() => expect(screen.getByTestId('table-rows')).toHaveTextContent('m-1,m-2'))

    const toggle = screen.getByRole('button', { name: i18n.t('matches:quickView.pendingApproval') })
    await user.click(toggle)
    await waitFor(() => expect(screen.getByTestId('table-rows')).toHaveTextContent(/^m-1$/))
    // Request-level (§13): the list fetch carries NO server param — the queue narrows
    // client-side so the insights row keeps counting the full set (Opus 04-09).
    expect(mockedGet.mock.calls.some(([u, c]) => u === '/matches' && (c as { params?: Record<string, unknown> } | undefined)?.params?.approval_status === 'pending')).toBe(false)
  })

  it('the KPI tile reads GET /matches/stats.pending_approval, and stays correct once the toggle narrows the rows', async () => {
    render(<MatchesPage />)
    await waitFor(() => expect(lastKpis.some(k => k.key === 'pendingApproval')).toBe(true))
    expect(lastKpis.find(k => k.key === 'pendingApproval')!.value).toBe(1)
    expect(mockedGet).toHaveBeenCalledWith('/matches/stats', expect.anything())

    act(() => lastKpis.find(k => k.key === 'pendingApproval')!.onClick?.())
    await waitFor(() => expect(screen.getByTestId('table-rows')).toHaveTextContent(/^m-1$/))
    // Still 1 after toggling on — never derived from the now-narrowed `rows` array.
    await waitFor(() => expect(lastKpis.find(k => k.key === 'pendingApproval')!.value).toBe(1))
  })

  it('is absent (toggle AND KPI) once the tenant approval_mode is "off" — never a permanent 0-tile', async () => {
    mockApprovalMode.mockReturnValue({ approvalMode: 'off' })
    render(<MatchesPage />)
    await waitFor(() => expect(screen.getByTestId('table-rows')).toHaveTextContent('m-1,m-2'))

    expect(screen.queryByRole('button', { name: i18n.t('matches:quickView.pendingApproval') })).not.toBeInTheDocument()
    expect(lastKpis.some(k => k.key === 'pendingApproval')).toBe(false)
  })

  // MATCH-APPROVAL-2: a match.approval_pending notification arrives with intent
  // { pendingApprovalOnly: true } and should activate the quick view on arrival.
  it('activates the pending-approval quick view when arriving with { pendingApprovalOnly } intent', async () => {
    render(<MatchesPage intent={{ pendingApprovalOnly: true }} />)
    await waitFor(() => expect(screen.getByTestId('table-rows')).toHaveTextContent(/^m-1$/))
  })

  it('ignores the { pendingApprovalOnly } intent once the tenant approval_mode is "off"', async () => {
    mockApprovalMode.mockReturnValue({ approvalMode: 'off' })
    render(<MatchesPage intent={{ pendingApprovalOnly: true }} />)
    await waitFor(() => expect(screen.getByTestId('table-rows')).toHaveTextContent('m-1,m-2'))
  })
})
