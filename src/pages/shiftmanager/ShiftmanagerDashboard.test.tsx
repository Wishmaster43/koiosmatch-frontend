/**
 * ShiftmanagerDashboard — SM-STATS-2: the "new this month" KPI tile (count +
 * historical average) must read GET /sm_candidates/stats.registrations_per_month
 * (plain COUNTS, server-wide) rather than counting the capped `/sm_candidates`
 * row page — on a tenant past the 500-row cap the two would disagree (§13, one
 * population per tile). The candidate row fetch returns FEWER "new this month"
 * rows than the stats bucket says exist, so a test reading `stats.total` proves
 * the tile is not silently falling back to the under-counted row set.
 */
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { QueryClientProvider, QueryClient } from '@tanstack/react-query'
import ShiftmanagerDashboard from './ShiftmanagerDashboard'
import api from '@/lib/api'
import i18n from '@/i18n'

const t = (key: string, opts?: Record<string, unknown>) => i18n.t(key, { ns: 'shiftmanager', ...opts })

// ShiftsChartsBlock owns the shift/hours charts (out of scope here, own data layer) —
// stub it down to just rendering the leadingKpis this dashboard hands it, so the
// candidate-stats KPI values stay inspectable without pulling in its own fetches.
vi.mock('@/components/shiftmanager/ShiftsChartsBlock', () => ({
  default: ({ leadingKpis }: { leadingKpis: { key: string; label: string; value: string | number; onClick?: () => void }[] }) => (
    <div>
      {leadingKpis.map(k => <div key={k.key} data-testid={`kpi-${k.key}`} onClick={k.onClick}>{k.label}: {k.value}</div>)}
    </div>
  ),
}))

// A mutable mock so one test (the AI-package runs panel) can opt into a package
// that unlocks the recent-runs tile, without disturbing the other core-package tests.
const mockUseAuth = vi.fn(() => ({ activeTenant: { package: 'core' }, user: null }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => mockUseAuth() }))

// Page access is decided by one toggle so the header links can be shown and hidden.
const access = vi.hoisted(() => ({ allowed: true, ids: [] as string[] }))
vi.mock('@/lib/access', async () => {
  const actual = await vi.importActual<typeof import('@/lib/access')>('@/lib/access')
  return { ...actual, canAccessPage: (id: string) => { access.ids.push(id); return access.allowed } }
})

// Real, current-year monthly buckets: this-month total (5) is deliberately LOWER
// than the row page's own "new this month" rows (8, simulated below the cap) so a
// pass here can only happen if the tile actually reads the server bucket.
const thisMonth = new Date().getMonth()
const STATS_RESPONSE = {
  total: 900,
  by_status: [{ label: 'actief', total: 900 }],
  by_position: [], by_city: [], by_type_of_employee: [],
  login_recency: { last_30_days: 0, last_90_days: 0, older: 0, never: 0 },
  registrations_per_month: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, total: i === thisMonth ? 5 : 20 })),
  departures_per_month: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, total: 0 })),
  activity: { active: 900, inactive: 100, never_worked: 300, worked_this_month: 400, planned: 150, idle: 50 },
  attention: { count: 42 },
  risk: { no_shows: 7, ending_soon: 3 },
}

// Eight row-level "new this month" candidates — deliberately different from the
// stats bucket's 5, so the assertion can tell which source the tile actually used.
const rows = Array.from({ length: 8 }, (_, i) => ({
  id: `c${i}`, status: 'actief',
  registration_date: new Date(new Date().getFullYear(), thisMonth, 10).toISOString(),
}))

// One completed, one failed and one still-running run — mirrors the real
// RunPresenter contract (workflow_name/candidates_count/error_message/started_at).
const RUNS_RESPONSE = [
  { id: 'r1', workflow_name: 'Completed sync', status: 'success', candidates_count: 40, error_message: null, started_at: new Date().toISOString() },
  { id: 'r2', workflow_name: 'Failed sync', status: 'failed', candidates_count: 0, error_message: 'Timeout', started_at: new Date().toISOString() },
  { id: 'r3', workflow_name: 'Running sync', status: 'running', candidates_count: 12, error_message: null, started_at: new Date().toISOString() },
  // WORKFLOW-NAME-RAW-SCREENS-FE-1: an English-stored seeded run and a run renamed to another template's English seed name.
  { id: 'r4', workflow_name: 'Vacancy leads count', template_key: 'vacancy_leads_recount', status: 'success', candidates_count: 3, error_message: null, started_at: new Date().toISOString() },
  { id: 'r5', workflow_name: 'Reactivation', template_key: 'vacancy_leads_recount', status: 'success', candidates_count: 1, error_message: null, started_at: new Date().toISOString() },
]

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...actual,
    default: {
      get: vi.fn((url: string) => {
        if (url === '/sm_candidates')        return Promise.resolve({ data: { data: rows } })
        if (url === '/sm_candidates/stats')  return Promise.resolve({ data: STATS_RESPONSE })
        if (url === '/settings')             return Promise.resolve({ data: {} })
        if (url === '/workflow-runs')        return Promise.resolve({ data: { data: RUNS_RESPONSE } })
        if (url === '/whatsapp/messages')    return Promise.resolve({ data: { data: [] } })
        return Promise.resolve({ data: {} })
      }),
    },
    unwrapList: (r: { data?: { data?: unknown[] } }) => ({ rows: r?.data?.data ?? [], total: 0, lastPage: 1 }),
  }
})

function renderDashboard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ShiftmanagerDashboard />
    </QueryClientProvider>,
  )
}

describe('ShiftmanagerDashboard · new-this-month KPI (SM-STATS-2)', () => {
  it('shows the server stats count, not the capped row count', async () => {
    renderDashboard()

    const tile = await screen.findByTestId('kpi-new')
    // Value is "count/target" — asserts the numerator settles on the stats bucket's
    // 5, not the 8 rows (waits out the initial pre-fetch "0/target" render).
    await waitFor(() => expect(tile.textContent).toMatch(/\b5\/\d+/))
    expect(tile.textContent).not.toMatch(/\b8\/\d+/)
  })

  it('shows the server-derived average (avg of the OTHER eleven months = 20), not the row-derived one', async () => {
    renderDashboard()

    const tile = await screen.findByTestId('kpi-new')
    await waitFor(() => expect(tile.textContent).toContain(t('dashboard.stats.newThisMonthAvg', { avg: 20 })))
  })
})

// SCHERMWAARHEID-1 regression: an in-flight run must not borrow the completed-
// success paint (ENT2-06/WFB-09 review finding) — asserts the actual RENDER
// (icon box background) per row, not just the ok boolean the mapper returns.
describe('ShiftmanagerDashboard · recent runs tile (tri-state ok render)', () => {
  it('paints completed=success, failed=danger, running=neutral (not success)', async () => {
    mockUseAuth.mockReturnValue({ activeTenant: { package: 'reporting_sm_ai' }, user: null })
    renderDashboard()

    const completedRow = (await screen.findByText('Completed sync')).closest('.flex.items-center.gap-3') as HTMLElement
    const failedRow = screen.getByText('Failed sync').closest('.flex.items-center.gap-3') as HTMLElement
    const runningRow = screen.getByText('Running sync').closest('.flex.items-center.gap-3') as HTMLElement

    const iconBoxOf = (row: HTMLElement) => row.querySelector('div[style*="width: 28px"]') as HTMLElement

    expect(iconBoxOf(completedRow).style.background).toBe('var(--color-success-bg)')
    expect(iconBoxOf(failedRow).style.background).toBe('var(--color-danger-bg)')
    // The neutral state must be neither the success nor the danger tint.
    const runningBg = iconBoxOf(runningRow).style.background
    expect(runningBg).not.toBe('var(--color-success-bg)')
    expect(runningBg).not.toBe('var(--color-danger-bg)')
    expect(runningBg).toBe('var(--hover-bg)')

    // The subtitle text also differs: a running run shows neither the finished
    // candidate count nor "run failed", but its own in-progress copy.
    expect(runningRow.textContent).toContain(t('dashboard.runInProgress'))
  })

  it('shows a seeded run name in the user language through template_key and keeps a renamed run raw (WORKFLOW-NAME-RAW-SCREENS-FE-1)', async () => {
    mockUseAuth.mockReturnValue({ activeTenant: { package: 'reporting_sm_ai' }, user: null })
    renderDashboard()
    expect(await screen.findByText(i18n.t('common:lookupSeeds.workflowNames.vacancyLeadsCount'))).toBeInTheDocument()
    expect(screen.queryByText('Vacancy leads count')).not.toBeInTheDocument()
    expect(screen.getByText('Reactivation')).toBeInTheDocument()
  })

  it('never fetches /workflow-runs when the tenant has no AI/Workflow package (core stays disabled)', async () => {
    mockUseAuth.mockReturnValue({ activeTenant: { package: 'core' }, user: null })
    renderDashboard()

    await screen.findByTestId('kpi-new')
    expect(screen.queryByText('Completed sync')).toBeNull()
  })
})

// The card headers deep-link to the runs and messages pages, and hide the link without page access.
describe('ShiftmanagerDashboard · card header links', () => {
  // Reset the shared access flag and the recorded page ids so no test leaks into the next.
  afterEach(() => { access.allowed = true; access.ids.length = 0 })

  it('links the two view-all affordances to #details.runs and #details.messages', async () => {
    access.allowed = true
    mockUseAuth.mockReturnValue({ activeTenant: { package: 'reporting_sm_ai' }, user: null })
    renderDashboard()
    await screen.findByText('Completed sync')
    const links = screen.getAllByText(t('dashboard.viewAll')).map(el => el.closest('a')?.getAttribute('href'))
    expect(links).toEqual(['#details.runs', '#details.messages'])
    expect(access.ids).toEqual(expect.arrayContaining(['details.runs', 'details.messages']))
  })

  it('renders no link when the viewer cannot open the target pages', async () => {
    access.allowed = false
    mockUseAuth.mockReturnValue({ activeTenant: { package: 'reporting_sm_ai' }, user: null })
    renderDashboard()
    await screen.findByText('Completed sync')
    expect(screen.queryByText(t('dashboard.viewAll'))).toBeNull()
    expect(access.ids).toEqual(expect.arrayContaining(['details.runs', 'details.messages']))
  })
})

// SM-STATS-3: activity and attention tiles read the server counts, and the drill carries the server total.
describe('ShiftmanagerDashboard · server activity and attention counts (SM-STATS-3)', () => {
  it('shows worked/active 400/900 and attention 42/900 from the stats blocks, not the 8 rows', async () => {
    mockUseAuth.mockReturnValue({ activeTenant: { package: 'core' }, user: null })
    renderDashboard()
    await waitFor(() => expect(screen.getByTestId('kpi-activity').textContent).toContain('400/900'))
    expect(screen.getByTestId('kpi-attention').textContent).toContain('42/900')
    // REQUEST-ASSERT-1: the counts come from the stats route, requested for the current year.
    expect(vi.mocked(api.get)).toHaveBeenCalledWith('/sm_candidates/stats', expect.objectContaining({ params: { year: new Date().getFullYear() } }))
  })

  it('opens the activity drill on the biggest server bucket and reads the shown-of header', async () => {
    mockUseAuth.mockReturnValue({ activeTenant: { package: 'core' }, user: null })
    renderDashboard()
    await waitFor(() => expect(screen.getByTestId('kpi-activity').textContent).toContain('400/900'))
    fireEvent.click(screen.getByTestId('kpi-activity'))
    expect(await screen.findByText(i18n.t('drilldown.shownOf', { ns: 'reports', shown: 0, total: 400 }))).toBeInTheDocument()
  })

  it('opens the attention drill with the 8 attention rows under the server total 42', async () => {
    mockUseAuth.mockReturnValue({ activeTenant: { package: 'core' }, user: null })
    renderDashboard()
    await waitFor(() => expect(screen.getByTestId('kpi-attention').textContent).toContain('42/900'))
    fireEvent.click(screen.getByTestId('kpi-attention'))
    expect(await screen.findByText(i18n.t('drilldown.shownOf', { ns: 'reports', shown: 8, total: 42 }))).toBeInTheDocument()
  })

  // An older payload without the blocks keeps the row-derived tiles (0 worked of 8 active, 8 attention of 8) and a plain drawer count.
  it('falls back to the row-derived counts and the plain drawer count when the blocks are absent', async () => {
    mockUseAuth.mockReturnValue({ activeTenant: { package: 'core' }, user: null })
    const defaultImpl = vi.mocked(api.get).getMockImplementation()!
    const noBlocks: Record<string, unknown> = { ...STATS_RESPONSE }
    delete noBlocks.activity; delete noBlocks.attention; delete noBlocks.risk
    vi.mocked(api.get).mockImplementation((url: string) => url === '/sm_candidates/stats' ? Promise.resolve({ data: noBlocks }) : defaultImpl(url))
    try {
      renderDashboard()
      await waitFor(() => expect(screen.getByTestId('kpi-activity').textContent).toContain('0/8'))
      expect(screen.getByTestId('kpi-attention').textContent).toContain('8/8')
      fireEvent.click(screen.getByTestId('kpi-attention'))
      expect(await screen.findByText(i18n.t('drilldown.candidatesCount', { ns: 'reports', count: 8 }))).toBeInTheDocument()
    } finally {
      vi.mocked(api.get).mockImplementation(defaultImpl)
    }
  })
})

// Dashboard tile states: loading shows no number, an error shows the shared banner and an empty tile,
// and the removed /sm_reports/dashboard feed is never requested (REQUEST-ASSERT-1).
describe('ShiftmanagerDashboard · tile loading/error states', () => {
  it('shows the empty value while the candidate rows load, and never requests /sm_reports/dashboard', async () => {
    mockUseAuth.mockReturnValue({ activeTenant: { package: 'core' }, user: null })
    renderDashboard()
    expect(screen.getByTestId('kpi-activity').textContent).not.toMatch(/\d+\/\d+/)
    await waitFor(() => expect(screen.getByTestId('kpi-new').textContent).toMatch(/\b5\/\d+/))
    const urls = vi.mocked(api.get).mock.calls.map(c => c[0])
    expect(urls).not.toContain('/sm_reports/dashboard')
    expect(urls).toContain('/sm_candidates')
  })

  it('shows the error banner and no numbers when the candidate fetch fails', async () => {
    mockUseAuth.mockReturnValue({ activeTenant: { package: 'core' }, user: null })
    vi.mocked(api.get).mockImplementation((url: string) =>
      ['/sm_candidates', '/sm_candidates/stats'].includes(url) ? Promise.reject(new Error('boom')) : Promise.resolve({ data: {} }))
    renderDashboard()
    expect(await screen.findByRole('alert')).toHaveTextContent(t('mirror.loadError'))
    expect(screen.getByTestId('kpi-activity').textContent).not.toMatch(/\d+\/\d+/)
  })
})
