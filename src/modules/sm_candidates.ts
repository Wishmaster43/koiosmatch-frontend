// sm_candidates module — fetch candidates from Shiftmanager.
import ShiftManagerMark from '../components/ui/ShiftManagerMark'
import { tintBg } from '@/lib/tint'
import { SM_CONNECTION_FIELD, smLimitField } from './_smFields'
import { SM_STATUS_LEGACY_VALUES } from './_smStatusAliases'

export default {
  type:  'sm_candidates',
  // GET/read side: gated on the reports MODULE 'sm' (Danny 23-07); the connector app only gates the POST/PATCH coupling side.
  module: 'sm',
  category: 'shiftmanager',
  label: 'Candidates',
  Icon:  ShiftManagerMark,
  color: 'var(--module-shiftmanager)',
  // §4 house tint (HUISSTIJL-1): the shared helper, not a hand-rolled color-mix literal.
  bg:    tintBg('var(--module-shiftmanager)'),
  schema: [
    // Which Shiftmanager link to sync from (tenant-scoped options from the API).
    SM_CONNECTION_FIELD,
    { key: 'search',   label: 'Search',           type: 'text',   placeholder: 'name or e-mail' },
    // SM-STATUS-LOOKUP-1 (batch Y): the status words come from GET /sm_lookups/employee-statuses (BE SmStatus::VOCABULARY
    // first, then every other word the tenant mirror holds); the stored value is the normalised Shiftmanager word and
    // EMPTY means all statuses, so the field carries no default. The batch V words all/active/inactive (and the old Dutch
    // all-word) stay BE aliases until `workflows:migrate-step-option-values --fix` ran; `legacyValues` (_smStatusAliases) lets
    // the panel SHOW such a stored alias as its current word (fields.tsx lookup_select) without rewriting the config.
    // The `order_by` select keeps the batch V contract words (WORKFLOW-STORED-DUTCH-VALUES-1, App\Support\Workflow\StepOptionValues).
    { key: 'status',   label: 'Status',           type: 'lookup_select', endpoint: '/sm_lookups/employee-statuses',
      placeholder: 'All statuses', help: 'Empty = all statuses.',
      legacyValues: SM_STATUS_LEGACY_VALUES },
    // SM-LIMIT-EMPTY-1: no default cap; empty = every page (CMBE 04-12: the job pages to the end on null).
    smLimitField(),
    { key: 'order_by', label: 'Sorting',          type: 'select', default: 'name',
      options: [{ value: 'name', label: 'Name' }, { value: 'registration_date', label: 'Registration date' }] },
  ],
}
