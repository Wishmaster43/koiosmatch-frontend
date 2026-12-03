// sm_candidates module — fetch candidates from Shiftmanager.
import ShiftManagerMark from '../components/ui/ShiftManagerMark'
import { tintBg } from '@/lib/tint'
import { SM_CONNECTION_FIELD, smLimitField } from './_smFields'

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
    // WORKFLOW-STORED-DUTCH-VALUES-1 (batch V): the option VALUES are the BE's English contract words
    // (App\Support\Workflow\StepOptionValues); a stored legacy Dutch spelling keeps working on the BE until
    // `workflows:migrate-step-option-values --fix` ran, and the panel shows it through the stored-value row
    // of fields.tsx. The LABELS translate through workflows:fieldOptions keyed by the label text.
    { key: 'status',   label: 'Status',           type: 'select', default: 'all',
      options: [{ value: 'all', label: 'All statuses' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }] },
    smLimitField(500),
    { key: 'order_by', label: 'Sorting',          type: 'select', default: 'name',
      options: [{ value: 'name', label: 'Name' }, { value: 'registration_date', label: 'Registration date' }] },
  ],
}
