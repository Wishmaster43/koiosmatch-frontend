/**
 * useSmLastSync — the Shiftmanager mirror's sync freshness, so the charts and report headers
 * can show how old the data is. Reads GET /dashboard's sync_sources (already the source of
 * truth on the main dashboard) and picks the Shiftmanager/planning entry. Cached.
 * SM-SYNC-STAMP-1: dashboard scope only (ShiftsChartsBlock); the Shiftmanager settings card
 * reads the same column from its own GET /integrations/shiftmanager/settings instead.
 * SM-SYNC-KIND-STAMP-1: the entry may carry last_synced_by_kind {candidates, customers, shifts};
 * a reader that names a kind takes that stamp and falls back to the connection stamp only while
 * the server does not send the per-kind map yet (older server), never when the kind is null.
 * SM-MANUAL-SYNC-GATE-1: the same entry carries next_allowed_at / last_manual_sync_at for the
 * manual sync button (useSmSyncSource).
 */
import { useQuery } from '@tanstack/react-query'
import { heavyGet } from '@/lib/heavyGet'
import type { SmSyncKind, SyncSource } from '@/types/dashboard'

// The shared query key of the dashboard's sync_sources list; useSmSync's poll invalidates it.
export const SM_SYNC_SOURCES_KEY = ['dashboard', 'sync-sources'] as const

// Cached lookup of the Shiftmanager / planning entry out of the dashboard's shared sync_sources list, matched loosely since tenant labels vary.
export function useSmSyncSource(enabled = true): SyncSource | null {
  const { data } = useQuery({
    queryKey: SM_SYNC_SOURCES_KEY,
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) => {
      const sources = (await heavyGet('/dashboard', { signal })).data?.sync_sources ?? []
      return (Array.isArray(sources) ? sources : []) as SyncSource[]
    },
  })
  return (data ?? []).find(s => /shift|planning|^sm/i.test(`${s.system ?? ''} ${s.label ?? ''}`)) ?? null
}

// The stamp a reader shows: the named kind's own stamp when the server sends the per-kind map, the connection stamp otherwise.
export function pickSyncStamp(source: SyncSource | null, kind?: SmSyncKind): { at: string | null; perKind: boolean } {
  const byKind = source?.last_synced_by_kind
  if (kind && byKind && typeof byKind === 'object') return { at: byKind[kind] ?? null, perKind: true }
  return { at: source?.last_synced_at ?? null, perKind: false }
}

// The stamp a report header shows for one sync kind, with the flag that picks the per-kind label.
export function useSmKindStamp(kind: SmSyncKind, enabled = true): { at: string | null; perKind: boolean } {
  return pickSyncStamp(useSmSyncSource(enabled), kind)
}

// The last sync moment (ISO) for the charts: per kind when named and available, else the connection stamp.
export function useSmLastSync(enabled = true, kind?: SmSyncKind): string | null {
  return pickSyncStamp(useSmSyncSource(enabled), kind).at
}
