/**
 * Shared types for the reports area (components/reports). These rows mirror
 * loosely-typed external data (Shiftmanager customers/candidates, workflow runs,
 * messages), so each interface declares the fields the reports actually render
 * and keeps a `[key: string]: unknown` index signature for the dynamic,
 * key-based sorting the tables do.
 */

// One selectable value in a report filter group (count shown as a small badge).
interface FilterOption {
  value: string | number
  label?: string
  count?: number
  // Optional semantic colour (status/funnel lookups) — shown as a soft dot.
  color?: string
}

// A filter group registered for the shared right-hand sidebar. Shape varies by
// `type` (period | global-search | location | date-range | search-select |
// radio | default checkbox); every variant field is optional and the index
// signature keeps it assignable to the context's generic FilterGroup.
export interface ReportFilterGroup {
  key: string
  label?: string
  category?: string
  type?: string
  options?: FilterOption[]
  selected?: Array<string | number>
  onToggle?: (value: string | number) => void
  value?: string
  onChange?: (value: string) => void
  years?: number[]
  city?: string
  radius?: string
  onCityChange?: (value: string) => void
  onRadiusChange?: (value: string) => void
  from?: string
  to?: string
  onFromChange?: (value: string) => void
  onToChange?: (value: string) => void
  placeholder?: string
  // 'number-range' group (WAVE 1c, opportunities pipeline value): two independent
  // optional numeric bounds — mirrors date-range's from/to shape but numeric.
  min?: number | null
  max?: number | null
  onMinChange?: (value: number | null) => void
  onMaxChange?: (value: number | null) => void
  // 'open' renders the options as an always-visible checkbox list (small fixed
  // lookups); default keeps the collapsed searchable dropdown (long lists).
  display?: 'open' | 'dropdown'
  // geo-radius group (place/postcode + km → server-side lat/lng/radius filter).
  applied?: { label: string } | null
  hint?: string | null
  km?: number
  onApply?: (query: string, km: number) => void
  onClear?: () => void
  // Optional default-collapse override for the right filter panel (punt 31) —
  // omit it and the panel picks a sensible default (first ~4 groups open).
  collapsed?: boolean
  [key: string]: unknown
}

// Per-step result inside a workflow run. `input`/`output` are the raw data
// bundles the step received and produced (shown expandable in the run drawer).
export interface RunStep {
  // RUN-INSPECTOR-1: the step's own db id (RunPresenter `id`, the path param for
  // GET /workflow-runs/{run}/steps/{step}) — distinct from `step_id` (the graph
  // node id) below. Absent on older runs recorded before this field landed.
  id?: string | number
  // WF-R3 live-run fields (present on runs from the queued engine).
  step_id?: string | number
  step_order?: number
  module_type?: string
  started_at?: string | null
  finished_at?: string | null
  summary?: string
  items?: number
  // Router step: the per-route distribution (Phase 2) — "→ Day shift: 12/40".
  routing?: Array<{ to_label?: string; matched?: number; total?: number; filtered?: number; handle?: string; overruled?: boolean }>
  // BLANK-FILTER-RUN-INSPECTOR-1 (BE RunPresenter, batch T): the stored filter fields this step ignored for a blank value
  // (field names only, never a value; [] when nothing was ignored; absent on older runs).
  ignored_filters?: string[]
  // NODE-PROGRESS-1: live loop progress ({done,total}) for the canvas node ring;
  // null/absent = atomic step (the node shows an indeterminate spinner instead).
  // `items` (SYNC-PROGRESS-1): live record counter for paged syncs — the ring
  // fills on pages (done/total) while the badge shows the fetched items.
  progress?: { done: number; total: number; items?: number } | null
  items_total?: number | null
  attempts?: number
  error?: string | null
  error_message?: string | null
  next_attempt_at?: string | null
  label?: string
  type?: string
  status?: string
  ok?: boolean
  message?: string
  // STEP-OUTCOMES-1 (CMBE c253fac6): the stable skip/outcome KEY of a side-effect step
  // (no_recipients · consent_missing · no_phone · no_email · no_device ·
  // device_not_connected · no_template · cap_reached · no_effect) — branch on this,
  // never on the sentence; the human sentence travels in `message`.
  reason?: string | null
  input?: unknown
  output?: unknown
  duration_ms?: number
  operations?: number
  // RUN-MESSAGES-1 (Danny 10-09 12:30: "I need to be able to see the message back here"): the
  // messages a send step produced — recipient, channel, status (+ reason), a PII-gated
  // preview, and the record the thread belongs to for the deep link. Absent on older runs.
  messages?: RunStepMessage[] | null
  [key: string]: unknown
}

// One message a send step wrote (RUN-MESSAGES-1 contract, read tolerantly).
export interface RunStepMessage {
  recipient_label?: string | null
  channel?: string | null
  status?: string | null
  reason?: string | null
  message_id?: string | number | null
  outbox_id?: string | number | null
  preview?: string | null
  conversation_id?: string | number | null
  subject?: { type: string; id: string | number } | null
}

// One workflow run (execution) row.
export interface RunRow {
  id?: string | number
  workflow_id?: string | number
  workflow_name?: string
  // WORKFLOW-NAME-RAW-SCREENS-FE-1 (BE batch R2, CONTRACT-CHANGELOG:26): the seeded template key next to the name, null for a bureau-built workflow; keys the seed translation.
  template_key?: string | null
  status?: string
  started_at?: string
  created_at?: string
  finished_at?: string
  completed_at?: string
  duration_ms?: number
  duration?: number
  candidates_count?: number
  candidates?: number
  trigger?: string
  trigger_type?: string
  triggered_by?: string
  user_name?: string
  // WF-LOG-WHO-1: the run's subject candidate (id + display ref + name), when the
  // trigger context carried one (e.g. the PDOK geocode scenario / event runs).
  candidate?: { id?: string; reference_number?: string | null; name?: string | null } | null
  error_message?: string
  // RUN-SKIPPED-REASON-FE-1: run-level reason the engine skipped or stopped
  // this run (N-006, additive BE contract) — display text, render verbatim.
  reason?: string | null
  step_results?: RunStep[]
  steps?: RunStep[]
  // WF-DRYRUN-FE-1: run-level boolean (never read from context — K-116's lesson:
  // context mutates step-to-step, this column can't). Drives the dry-run banner.
  dry_run?: boolean
  // WF-RELATIONS-FE-1: this run's lineage when a parent workflow started it via
  // workflow_call — read tolerantly from either the run's own context object or
  // promoted top-level fields (the exact read shape isn't pinned by the contract
  // doc), root-first. Absent/empty on a root-level run (no parent) — the honest
  // empty case, see RunLineage.
  context?: {
    parent_run_id?: string | number | null
    parent_workflow_id?: string | number | null
    call_chain?: Array<{ id?: string | number; name?: string } | string | number>
    [key: string]: unknown
  } | null
  parent_run_id?: string | number | null
  parent_workflow_id?: string | number | null
  call_chain?: Array<{ id?: string | number; name?: string } | string | number>
  // K-254: GET /workflow-runs/{id} (detail only — list rows carry [] on purpose).
  child_runs?: Array<{ id?: string | number; workflow_id?: string | number; status?: string }>
  [key: string]: unknown
}

// A candidate's per-step global rate (Shiftmanager).
export interface GlobalRate {
  global_rate?: { internal_description?: string }
  step_name?: string
  hour_rate?: number | string | null
  is_default_step?: number
  [key: string]: unknown
}

// A candidate feature/characteristic tag.
export interface CandidateFeature { name?: string; [key: string]: unknown }

// Candidate row used by the candidate report table + drawers (Shiftmanager mirror).
export interface ReportCandidate {
  id?: string | number
  firstname?: string
  lastname?: string
  email?: string
  position?: string
  mobile?: string
  phone?: string
  city?: string
  status?: string
  registration_date?: string
  last_login_at?: string
  last_planned_shift?: string
  last_worked_shift?: string
  end_date_employment?: string
  number_of_times_worked?: number
  no_shows?: number
  no_show_count?: number
  cancellations?: number
  features?: CandidateFeature[]
  global_rate_summary?: GlobalRate[]
  [key: string]: unknown
}

// Department row (flattened from customer → location → department).
export interface ReportDepartment {
  id?: string | number
  name?: string
  cost_center?: string
  external_id?: string | number
  remarks?: string
  location_name?: string
  location_id?: string | number
  location_status?: string
  customer_name?: string
  customer_id?: string | number
  [key: string]: unknown
}

// Location row (flattened from customer → location).
export interface ReportLocation {
  id?: string | number
  name?: string
  status?: string
  street?: string
  house_number?: string
  postal_code?: string
  city?: string
  country?: string
  address?: string
  external_id?: string | number
  dept_count?: number
  departments?: ReportDepartment[]
  customer_name?: string
  customer_id?: string | number
  [key: string]: unknown
}

// Contact-person row (flattened from a customer's contacts).
export interface ReportContact {
  id?: string | number
  firstname?: string
  lastname?: string
  email?: string
  mobile?: string
  phone?: string
  function_title?: string
  salutation?: string
  remarks?: string
  scheduled_order_contact?: boolean | number
  customer_name?: string
  customer_id?: string | number
  location_count?: number
  [key: string]: unknown
}

// Customer row + nested locations/contacts.
export interface ReportCustomer {
  id?: string | number
  name?: string
  debtor_number?: string
  status?: string
  account_manager?: string
  external_id?: string | number
  locations?: ReportLocation[]
  contacts?: ReportContact[]
  [key: string]: unknown
}

// Message row (WhatsApp/email) + drawer detail.
export interface MessageRow {
  id?: string | number
  channel?: string
  status?: string
  subject?: string
  template_name?: string
  workflow_name?: string
  recipient_name?: string
  recipient_phone?: string
  recipient_email?: string
  to_phone?: string
  to_email?: string
  sent_at?: string
  created_at?: string
  delivered_at?: string
  read_at?: string
  body?: string
  error_message?: string
  [key: string]: unknown
}

// Sort state shared by the report tables.
export interface SortState { key: string; dir: 'asc' | 'desc' }
