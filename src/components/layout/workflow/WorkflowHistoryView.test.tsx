import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { queryClient } from '@/lib/queryClient'
import api from '@/lib/api'
import WorkflowHistoryView from './WorkflowHistoryView'

// The history view fetches this workflow's runs on mount → stub the api client.
// Keep the real unwrap/unwrapList (importActual) — only the default client is stubbed.
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...actual, default: { get: vi.fn() } }
})

// Raw key passthrough (assertions target stable keys, not locale copy) + a
// MUTABLE `i18n.language` (vi.hoisted ref, changed per test below) so
// useDateFormat()'s useLocale() (now used for the started_at column) never
// touches the real i18next singleton — mirrors the house pattern (see
// RetentionConsentBlock.test.tsx). `@/i18n` itself is mocked too: importing the
// real module self-initialises i18next as a side effect (its own
// `i18n.use(initReactI18next).init(...)`), which would otherwise crash under
// the react-i18next mock above (no initReactI18next export) — see
// lib/countries.ts's file-header note on the same landmine.
const activeI18n = vi.hoisted(() => ({ language: 'nl', exists: () => false }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: activeI18n }),
}))
vi.mock('@/i18n', () => ({ LOCALE_BY_LANG: { nl: 'nl-NL', en: 'en-GB' } }))

const run = { id: 1, status: 'success', started_at: '2026-06-23T10:00:00Z', trigger: 'manual', duration_ms: 5000 }

describe('WorkflowHistoryView', () => {
  // Braces are load-bearing: mockReset() returns the mock, and a function returned
  // from beforeEach becomes a vitest cleanup hook that CALLS it argless (VACTAB-TEST-1).
  beforeEach(() => { vi.mocked(api.get).mockReset(); queryClient.clear(); activeI18n.language = 'nl' })
  afterEach(() => vi.useRealTimers())

  it('shows the loading state while runs are fetching', async () => {
    // Deferred promise: assert loading, then resolve so the worker settles cleanly.
    let resolve!: (v: unknown) => void
    vi.mocked(api.get).mockReturnValue(new Promise(r => { resolve = r }))
    render(<WorkflowHistoryView workflowId={1} />)
    expect(screen.getByText('runs.loading')).toBeInTheDocument()
    resolve({ data: [] })
    await screen.findByText('runs.editorEmpty')
  })

  it('shows the empty state when there are no runs', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [] })
    render(<WorkflowHistoryView workflowId={1} />)
    expect(await screen.findByText('runs.editorEmpty')).toBeInTheDocument()
  })

  // D8 audit fix: a failed runs fetch must read as an error, never as the
  // "no runs yet" empty state (§3A four UI states).
  it('shows an error banner, not the empty state, when the runs fetch fails', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('network'))
    render(<WorkflowHistoryView workflowId={1} />)
    expect(await screen.findByText('runs.loadError')).toBeInTheDocument()
    expect(screen.queryByText('runs.editorEmpty')).not.toBeInTheDocument()
  })

  // AUDIT-BE-1-16: the run history requests its page size explicitly (server
  // default is now 25, clamped 1-100) instead of relying on an unstated default.
  it('requests the run list with per_page=25', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [] })
    render(<WorkflowHistoryView workflowId={1} />)
    await screen.findByText('runs.editorEmpty')
    expect(api.get).toHaveBeenCalledWith('/workflows/1/runs?per_page=25', expect.anything())
  })

  it('renders a run row and opens the drawer on click', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [run] })
    render(<WorkflowHistoryView workflowId={1} />)
    const triggerCell = await screen.findByText('manual')
    fireEvent.click(triggerCell)
    expect(await screen.findByText('runs.drawer.timeline')).toBeInTheDocument()
  })

  // FINISH audit (2026-08): the started_at column used to hardcode 'nl-NL' in a
  // toLocaleDateString call — now it reuses useDateFormat().formatDate, so the
  // separator follows the active app language (dd-mm vs dd/mm), never a fixed locale.
  // DATUM-1 (25-08): the numeric date keeps ONE shape in every language — DD-MM-YYYY.
  // This test used to assert the locale's own shape (en-GB '23/06/2026'), which is
  // exactly the notation Danny banned; measured live on #applications with the UI in
  // English before the house formatter was pinned. It still guards what it was written
  // for (the date goes through the shared hook, never a hardcoded nl-NL string), but
  // now against the canonical shape.
  it('renders started_at as DD-MM-YYYY in every app language (DATUM-1)', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [run] })
    const { unmount } = render(<WorkflowHistoryView workflowId={1} />)
    expect(await screen.findByText('23-06-2026')).toBeInTheDocument()
    unmount()

    activeI18n.language = 'en'
    render(<WorkflowHistoryView workflowId={1} />)
    expect(await screen.findByText('23-06-2026')).toBeInTheDocument()
  })

  // P39: the chevron expands the row inline WITHOUT opening the drawer, reading
  // straight off the already-fetched list row (step data rides `run`, not a new fetch).
  it('expands a row inline on chevron click without opening the drawer', async () => {
    const runWithSteps = { ...run, step_results: [{ label: 'Sync candidates', status: 'success' }] }
    vi.mocked(api.get).mockResolvedValue({ data: [runWithSteps] })
    render(<WorkflowHistoryView workflowId={1} />)
    await screen.findByText('manual')

    const toggle = screen.getByRole('button', { name: 'runs.cols.expand' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(await screen.findByText('Sync candidates')).toBeInTheDocument()
    expect(screen.queryByText('runs.drawer.timeline')).not.toBeInTheDocument()
  })

  it('still opens the drawer when clicking the row outside the chevron', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [run] })
    render(<WorkflowHistoryView workflowId={1} />)
    const triggerCell = await screen.findByText('manual')
    fireEvent.click(triggerCell)
    expect(await screen.findByText('runs.drawer.timeline')).toBeInTheDocument()
  })

  // WF-DRYRUN-FE-1: the banner rides the RUN-LEVEL `dry_run` boolean — never a
  // per-step guess — and renders ONLY when it is actually true.
  it('shows the dry-run banner only when dry_run is true on the expanded row', async () => {
    const dryRun = { ...run, dry_run: true, step_results: [{ label: 'WhatsApp versturen', status: 'skipped' }] }
    vi.mocked(api.get).mockResolvedValue({ data: [dryRun] })
    render(<WorkflowHistoryView workflowId={1} />)
    await screen.findByText('manual')
    fireEvent.click(screen.getByRole('button', { name: 'runs.cols.expand' }))
    expect(await screen.findByText('runs.dryRun.banner')).toBeInTheDocument()
  })

  it('renders no dry-run banner for a normal (non-dry) run', async () => {
    const normalRun = { ...run, step_results: [{ label: 'Sync candidates', status: 'success' }] }
    vi.mocked(api.get).mockResolvedValue({ data: [normalRun] })
    render(<WorkflowHistoryView workflowId={1} />)
    await screen.findByText('manual')
    fireEvent.click(screen.getByRole('button', { name: 'runs.cols.expand' }))
    await screen.findByText('Sync candidates')
    expect(screen.queryByText('runs.dryRun.banner')).not.toBeInTheDocument()
  })
})

// VAC-RUNS-TAB-1: the vacancy mode reads the vacancy-filtered run list and names the workflow per row.
// RUN-COUNT-LABEL-1 (Danny 04-12: "ik zit bij sync diensten maar zie de uitvoeringen van kandidaten???"):
// the expanded tile names the start module's entity and, for a shifts sync, shows its real total.
describe('WorkflowHistoryView · run count tile per start module', () => {
  beforeEach(() => { queryClient.clear() })
  it('labels the expanded count after the start module and reads the sm_sync shift total', async () => {
    const shiftsRun = { ...run, candidates_count: 100, step_results: [
      { step_id: 's1', step_order: 1, module_type: 'sm_shifts', label: 'Shifts sync', status: 'success', output: { sm_sync: { shifts: 1194 } } },
    ] }
    vi.mocked(api.get).mockResolvedValue({ data: [shiftsRun] })
    render(<WorkflowHistoryView workflowId={1} />)
    await screen.findByText('manual')
    fireEvent.click(screen.getByRole('button', { name: 'runs.cols.expand' }))
    expect(await screen.findByText('runs.drawer.shifts')).toBeInTheDocument()
    // The nl locale of the mocked i18n: 1194 renders as 1.194 (GETALLEN-1), never the processed count 100.
    expect(screen.getByText('1.194')).toBeInTheDocument()
    expect(screen.queryByText('runs.drawer.candidates')).not.toBeInTheDocument()
  })
})

describe('WorkflowHistoryView · vacancyId mode', () => {
  beforeEach(() => { vi.mocked(api.get).mockReset(); queryClient.clear() })

  it('requests /workflow-runs?vacancy_id= and renders a workflow column with the run\'s workflow name', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { data: [{ ...run, workflow_name: 'Leads herberekenen (één vacature)' }] } })
    render(<WorkflowHistoryView vacancyId="v-1" />)
    expect(await screen.findByText('Leads herberekenen (één vacature)')).toBeInTheDocument()
    expect(screen.getByText('runs.cols.workflow')).toBeInTheDocument()
    expect(screen.getByText('runs.vacancyTitle')).toBeInTheDocument()
    expect(vi.mocked(api.get).mock.calls[0][0]).toBe('/workflow-runs?vacancy_id=v-1&per_page=25')
  })

  it('shows the vacancy-specific empty copy when the vacancy has no runs', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { data: [] } })
    render(<WorkflowHistoryView vacancyId="v-1" />)
    expect(await screen.findByText('runs.vacancyEmpty')).toBeInTheDocument()
  })
})

// WORKFLOW-NAME-RAW-SCREENS-FE-1: the per-vacancy workflow column resolves the seeded name through template_key; with the
// key-echo t and an i18n that knows the key, the resolved i18n KEY is what renders (KEY-ECHO-TEST-1).
describe('WorkflowHistoryView · seeded workflow name (per-vacancy column)', () => {
  beforeEach(() => { vi.mocked(api.get).mockReset(); queryClient.clear() })
  afterEach(() => vi.useRealTimers())
  it('echoes the lookupSeeds key for an English-stored seed name and keeps a renamed run raw', async () => {
    const stub = activeI18n as { exists: () => boolean }
    stub.exists = () => true
    try {
      vi.mocked(api.get).mockResolvedValue({ data: [
        { ...run, id: 11, workflow_name: 'Vacancy leads count', template_key: 'vacancy_leads_recount' },
        { ...run, id: 12, workflow_name: 'Reactivation', template_key: 'vacancy_leads_recount' },
      ] })
      render(<WorkflowHistoryView vacancyId={7} />)
      expect(await screen.findByText('lookupSeeds.workflowNames.vacancyLeadsCount')).toBeInTheDocument()
      expect(screen.getByText('Reactivation')).toBeInTheDocument()
    } finally {
      stub.exists = () => false
    }
  })

  it('refetches after 5 s while a run is still running, and stops once every row is terminal', async () => {
    vi.useFakeTimers()
    vi.mocked(api.get).mockResolvedValueOnce({ data: [{ ...run, status: 'running' }] })
    vi.mocked(api.get).mockResolvedValue({ data: [run] })
    render(<WorkflowHistoryView workflowId={1} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    expect(api.get).toHaveBeenCalledTimes(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(api.get).toHaveBeenCalledTimes(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(15000) })
    expect(api.get).toHaveBeenCalledTimes(2)
  })
})
