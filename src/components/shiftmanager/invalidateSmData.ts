/**
 * invalidateSmData — marks every cached query a Shiftmanager sync can change as
 * stale (LIVE-DATA-1 rule 4: a landed server job invalidates the keys it feeds),
 * so mounted readers refetch and unmounted ones refetch on next mount.
 */
import type { QueryClient } from '@tanstack/react-query'

// Key prefixes fed by a Shiftmanager sync (dashboard covers sync-sources and the dashboard payloads).
export const SM_DATA_KEY_PREFIXES: ReadonlyArray<readonly string[]> = [
  ['dashboard'],
  ['sm_reports'], ['sm_candidates'], ['sm_shift_analysis'], ['sm_contacts'],
  ['sm_locations'], ['sm_departments'], ['sm_customers'], ['sm_orders'],
  ['workflow-runs', 'dash'], ['whatsapp', 'messages', 'dash'],
]

// Invalidates every prefix above in parallel; resolves once all refetches settled.
export function invalidateSmData(queryClient: QueryClient): Promise<unknown> {
  return Promise.all(SM_DATA_KEY_PREFIXES.map(queryKey => queryClient.invalidateQueries({ queryKey: [...queryKey] })))
}
