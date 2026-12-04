// sm_customers module — sync customers from Shiftmanager into the mirror.
import ShiftManagerMark from '../components/ui/ShiftManagerMark'
import { SM_CONNECTION_FIELD, smLimitField } from './_smFields'

export default {
  type:  'sm_customers',
  // GET/read side: gated on the reports MODULE 'sm' (Danny 23-07); the connector app only gates the POST/PATCH coupling side.
  module: 'sm',
  category: 'shiftmanager',
  label: 'Customers',
  Icon:  ShiftManagerMark,
  color: 'var(--module-shiftmanager)',
  bg:    'color-mix(in srgb, var(--module-shiftmanager) 8%, transparent)',
  // Only fields the sync actually reads (search/status were dead leftovers).
  schema: [
    SM_CONNECTION_FIELD,
    // SM-LIMIT-EMPTY-1: no default cap; empty = every page (CMBE 04-12: the job pages to the end on null).
    smLimitField(),
  ],
}
