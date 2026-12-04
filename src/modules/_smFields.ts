// Shared Shiftmanager schema fields — the `connection_id` field (and the
// `limit` field shape) is repeated byte-identical across every sm_*.ts module;
// this is the one place that defines them so the family stays in sync when
// the endpoint, label or default changes (CLONE-BY-CONSTRUCTION-1).
import type { SchemaField } from './types'

// Which Shiftmanager link to sync from (tenant-scoped options from the API).
export const SM_CONNECTION_FIELD: SchemaField = {
  key: 'connection_id',
  label: 'Shiftmanager account',
  type: 'lookup_select',
  endpoint: '/planning-connections',
}

// The "Max. items" number field. With a default, the panel shows and persists that cap
// (DEFAULT-PERSIST-2). Without one (`smLimitField()`), the field starts EMPTY and its hint
// says what empty means: the cap is a TOTAL over all pages (Danny read 500 as a page size),
// and the engine reads a blank limit as "no cap" and pages through everything (SM-LIMIT-EMPTY-1,
// Danny 04-12 "ik wil alle pagina's van deze datum"). Only the three sync steps whose jobs really
// page to the end drop their default (shifts, candidates, customers; CMBE 04-12); the fetch and
// write-back steps keep a VISIBLE default because their modules fall back to it on empty.
export function smLimitField(defaultValue?: number): SchemaField {
  if (defaultValue === undefined) {
    return { key: 'limit', label: 'Max. items', type: 'number', hint: 'Total over all pages. Empty = fetch everything.' }
  }
  return { key: 'limit', label: 'Max. items', type: 'number', default: defaultValue, placeholder: String(defaultValue) }
}
