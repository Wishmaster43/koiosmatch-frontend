// candidate_filter module — fetch/narrow the candidate list from the planning
// connection (the first step of the Offering Shifts chains). Field keys mirror
// App\Workflow\Modules\CandidateFilterModule::configSchema() exactly (WF-BUILDER-VELDEN-1).
import ShiftManagerMark from '../components/ui/ShiftManagerMark'
// HUISSTIJL-1: the §4 soft-tint formula lives in lib/tint, never a hand-rolled
// color-mix literal per module (herhaal-slotaudit r3).
import { tint } from '@/lib/tint'

export default {
  type:  'candidate_filter',
  app:   'shiftmanager',
  category: 'shiftmanager',
  label: 'Fetch candidates',
  Icon:  ShiftManagerMark,
  color: 'var(--module-shiftmanager)',
  bg:    tint('var(--module-shiftmanager)', 8),
  schema: [
    // default false = the engine's own reading of an ABSENT key (`! empty(...)`): a
    // fresh node persists no config, so the toggle must paint what the engine does.
    { key: 'ai_enabled', label: 'Only AI-enabled candidates', type: 'boolean', default: false },
    // WF-BUILDER-VELDEN-1: `pools`/`positions` filter the SHIFTMANAGER mirror table
    // (SmCandidate.pools is a raw JSON array, SmCandidate.position a plain string column) —
    // there is NO tenant-CRUD lookup behind either one (unlike the native candidate's own
    // /pools Talent-pools or /functions Functions lookups, a different table entirely), so
    // a `source`/`endpoint` here would validate against the wrong vocabulary. Free-entry
    // multiselect (no source, no options) is MultiSelectField's own documented fallback
    // for exactly this case — type a value, press Enter to add it as a chip.
    { key: 'pools',     label: 'Pools',    type: 'multiselect',
      help: 'Leave empty for all pools' },
    { key: 'positions', label: 'Functions', type: 'multiselect',
      help: 'Leave empty for all functions' },
    // WORKFLOW-STORED-DUTCH-VALUES-1 (batch V): English contract values; the BE reads them through
    // StepOptionValues::mirrorStatus + SmStatus::sqlNormalised (CandidateFilterModule.php:51-54), so a
    // stored legacy 'actief' keeps matching until the one-time command ran. Default 'active' mirrors
    // CandidateFilterModule::configSchema; since DEFAULT-PERSIST-1 a schema default is SEEDED into the
    // node config, so the card shows exactly what the engine filters on. Like pools/positions above,
    // this filters the SHIFTMANAGER mirror's raw `status` column, not the native candidate's deployability
    // lookup (/settings/candidate-lookups/statuses, a different vocabulary), so a `source` here would
    // validate the picker against the wrong lookup. Measured: every other Shiftmanager/HelloFlex mirror
    // module hardcodes its status options for the same reason.
    { key: 'status', label: 'Status', type: 'select', default: 'active',
      options: [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }] },
    { key: 'last_contact_days', label: 'Not contacted in (days)', type: 'number' },
    { key: 'last_worked_days',  label: 'Last shift at least X days ago', type: 'number', placeholder: '30' },
    { key: 'no_show_max',       label: 'Maximum number of no-shows', type: 'number', placeholder: '3' },
  ],
}
