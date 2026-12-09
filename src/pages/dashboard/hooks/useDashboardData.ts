/**
 * useDashboardData — the dashboard's server state in one hook (audit item 21):
 * the two stats aggregates and the main /dashboard summary + /dashboard/charts
 * (refetched when the topbar filters change). Extracted from Dashboard.tsx so
 * the component stays declarative (§3); behaviour is identical — heavyGet
 * dedup/cooldown (PERF-DASH-1), fail-soft catches, and abort on tenant/filter
 * change all preserved verbatim.
 *
 * /candidates/stats and /dashboard are the two CRITICAL feeds the KPI strip and
 * charts render from — a failure there must surface as a real error, not a
 * dashboard full of "—" that reads as genuine zeros (audit finding). Their own
 * loading/error is tracked and combined into the returned `loading`/`error`.
 * /opportunities/stats stays best-effort/fail-soft, unchanged — it is an
 * optional enrichment (pipeline_hours), not the page's core data.
 *
 * K1 (DASH-KPI-SERVER-FE-1, BE K-168): the /dashboard payload now carries a
 * server-computed `kpis` block, so the matches/vacancies meta.total probe
 * fetches and the /applications/stats attention feed were dropped — nothing
 * renders from them any more (§8 never fetch what nothing renders).
 */
import { useCallback } from 'react'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { queryClient } from '@/lib/queryClient'
import { unwrap } from '@/lib/api'
import { heavyGet } from '@/lib/heavyGet'
import type { Id } from '@/types/common'

// Shared key prefix of every dashboard payload (LIVE-DATA-1: a sync or mutation invalidates by this prefix).
export const DASHBOARD_KEY = ['dashboard'] as const

// Loose server shapes — the dashboard reads defensively (mirrors the old inline types).
export interface DashboardServerState<Stats, Opp, Dash, Charts> {
  stats: Stats | null
  opp: Opp | null
  dash: Dash | null
  dashCharts: Charts | null
  loading: boolean
  error: boolean
  retry: () => void
}

// Owns the dashboard's server state: the two critical feeds (candidates/stats,
// /dashboard) surface a real error, the two enrichment feeds stay fail-soft.
export function useDashboardData<Stats, Opp, Dash, Charts>({ tenantId, filterParams }: {
  tenantId?: Id | null
  // Single-value dashboard filters (period/status/location_id) — a NEW OBJECT per
  // change is fine: the effect keys on its serialised form to avoid loops.
  filterParams: Record<string, unknown>
}): DashboardServerState<Stats, Opp, Dash, Charts> {
  // LIVE-DATA-1: the four payloads live in react-query (global staleTime + refetch on focus); no retry, as before.
  // Critical feeds surface a real error; the two enrichment feeds stay fail-soft (null on failure).
  const filterKey = JSON.stringify(filterParams)
  const params = filterParams
  const statsQ = useQuery({
    queryKey: [...DASHBOARD_KEY, 'candidate-stats', tenantId ?? null],
    queryFn: async ({ signal }) => unwrap<Stats>(await heavyGet('/candidates/stats', { signal })) ?? null,
    retry: false,
  }, queryClient)
  const oppQ = useQuery({
    queryKey: [...DASHBOARD_KEY, 'opportunity-stats', tenantId ?? null],
    queryFn: async ({ signal }) => {
      try { return unwrap<Opp>(await heavyGet('/opportunities/stats', { signal })) ?? null } catch (err) { if (signal.aborted) throw err; return null }
    },
    retry: false,
  }, queryClient)
  const dashQ = useQuery({
    queryKey: [...DASHBOARD_KEY, 'summary', tenantId ?? null, filterKey],
    queryFn: async ({ signal }) => ((await heavyGet('/dashboard', { params, signal })).data as Dash) ?? null,
    retry: false,
    placeholderData: keepPreviousData,
  }, queryClient)
  const chartsQ = useQuery({
    queryKey: [...DASHBOARD_KEY, 'charts', tenantId ?? null, filterKey],
    queryFn: async ({ signal }) => {
      try { return unwrap<Charts>(await heavyGet('/dashboard/charts', { params, signal })) ?? null } catch (err) { if (signal.aborted) throw err; return null }
    },
    retry: false,
    placeholderData: keepPreviousData,
  }, queryClient)

  // The "retry" the error notice offers: refetch every payload.
  const retry = useCallback(() => {
    void statsQ.refetch(); void oppQ.refetch(); void dashQ.refetch(); void chartsQ.refetch()
  }, [statsQ, oppQ, dashQ, chartsQ])

  return {
    stats: statsQ.data ?? null, opp: oppQ.data ?? null, dash: dashQ.data ?? null, dashCharts: chartsQ.data ?? null,
    // A filter change shows placeholder data, which still counts as loading for the critical summary.
    loading: statsQ.isPending || dashQ.isPending || dashQ.isPlaceholderData,
    error: statsQ.isError || dashQ.isError, retry,
  }
}
