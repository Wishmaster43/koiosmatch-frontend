// hf_candidates module — fetch candidates from HelloFlex.
import HelloFlexMark from '../components/ui/HelloFlexMark'

export default {
  type:  'hf_candidates',
  // GET/read side: gated on the reports MODULE 'hf' (Danny 23-07); 'helloflex' was moreover never a valid app key.
  module: 'hf',
  category: 'helloflex',
  label: 'Candidates',
  Icon:  HelloFlexMark,
  color: 'var(--module-helloflex)',
  bg:    'color-mix(in srgb, var(--module-helloflex) 12%, transparent)',
  schema: [
    { key: 'search',   label: 'Search',           type: 'text',   placeholder: 'name or e-mail' },
    // OPEN (r2): no BE hf-filter equivalent was found for this option set — the
    // real HelloFlex vocabulary is unmeasured; awaiting BE truth before changing values.
    { key: 'status',   label: 'Status',           type: 'select', options: ['alle', 'actief', 'inactief', 'beschikbaar'] },
    { key: 'limit',    label: 'Max. candidates',  type: 'number', placeholder: '100' },
    // English sort values (WORKFLOW-STORED-DUTCH-VALUES-1 sweep, FE-only: no BE reader of hf order_by, measured 03-12).
    { key: 'order_by', label: 'Sorting',          type: 'select',
      options: [{ value: 'name', label: 'Name' }, { value: 'registration_date', label: 'Registration date' }, { value: 'last_shift', label: 'Last shift' }] },
  ],
}
