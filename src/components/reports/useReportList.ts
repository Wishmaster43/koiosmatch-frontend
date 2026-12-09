import { useQuery } from '@tanstack/react-query'
import api, { unwrapList } from '@/lib/api'
import { queryClient } from '@/lib/queryClient'

// Key prefix of every report list, so a run or message landing can invalidate them all.
export const REPORT_LIST_KEY = ['reports'] as const

interface ReportListOptions<T> {
  /** Poll interval in ms, false to stop, or a function that decides from the loaded rows. */
  refetchInterval?: number | false | ((rows: T[]) => number | false)
}

/**
 * useReportList — generic read-only list loader for the single-endpoint report
 * tables (runs, messages, …). Reads `url` through react-query (LIVE-DATA-1),
 * unwraps `{ data }` / a bare array, and exposes `{ rows, loading, error }`. A
 * failed request sets `error` and empty rows, never the empty state.
 *
 * Optional `baseURL` points a workflow-EXECUTION caller at the configurable
 * workflow base (lib/workflowApi); `options.refetchInterval` lets a caller poll
 * while its rows are still moving.
 */
export function useReportList<T>(url: string, baseURL?: string, options?: ReportListOptions<T>): { rows: T[]; loading: boolean; error: boolean } {
  const interval = options?.refetchInterval
  const query = useQuery({
    queryKey: [...REPORT_LIST_KEY, url, baseURL ?? null],
    // The abort signal cancels a superseded request; the config stays `undefined` without a baseURL.
    queryFn: async ({ signal }) => {
      const res = await api.get(url, baseURL ? { baseURL, signal } : { signal })
      return unwrapList<T>(res).rows
    },
    refetchInterval: typeof interval === 'function'
      ? q => interval((q.state.data as T[] | undefined) ?? [])
      : interval,
    retry: false,
  }, queryClient)

  return { rows: query.isError ? [] : (query.data ?? []), loading: query.isPending, error: query.isError }
}
