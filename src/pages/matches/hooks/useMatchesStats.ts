/**
 * useMatchesStats — MATCH-APPROVAL-QUICKVIEW: the 'Te beoordelen' KPI tile reads
 * GET /matches/stats.pending_approval (MatchController::stats, aggregated over the
 * SAME MatchQuery-filtered base the list uses) instead of counting the already-
 * loaded rows client-side. Deliberately never sends `approval_status` itself — the
 * tile must keep showing the true pending count regardless of whether the quick
 * view toggle that narrows the TABLE is on, or the number would collapse to "all
 * visible rows" the moment someone turns the toggle on. `includeArchived` mirrors
 * the same flag useMatches sends so both describe the same archived-state population.
 */
import { useQuery } from '@tanstack/react-query'
import api from '@/lib/api'
import { queryClient } from '@/lib/queryClient'
import type { MatchStats } from '@/types/match'

// Shared stats key prefix: every KPI-moving mutation invalidates exactly this (LIVE-DATA-1).
export const MATCHES_STATS_KEY = ['matches', 'stats'] as const

// Drop the cached /matches/stats so the KPI tile refetches after a mutation resolves.
export const invalidateMatchesStats = () => queryClient.invalidateQueries({ queryKey: MATCHES_STATS_KEY })

// Server KPI counts in react-query (LIVE-DATA-1); a failing endpoint stays null, never a fake zero.
export function useMatchesStats(includeArchived: boolean = false) {
  const q = useQuery({
    queryKey: [...MATCHES_STATS_KEY, includeArchived],
    queryFn: async ({ signal }): Promise<number> => {
      const params: Record<string, unknown> = {}
      if (includeArchived) params.include_archived = 1
      const r = await api.get('/matches/stats', { params, signal })
      return (r.data as MatchStats | undefined)?.pending_approval ?? 0
    },
  }, queryClient)
  return { pendingApproval: q.isError ? null : (q.data ?? null), loading: q.isLoading, error: q.error }
}
