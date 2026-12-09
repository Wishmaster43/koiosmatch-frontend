/**
 * useTasksData — data layer for TasksPage (§0.3 size split, mirrors
 * useCandidatesData): loads the active task list, lazily loads archived tasks
 * while the archived toggle is on, and decorates every row with its lookup
 * label/colour (status/priority/type) so the list, donuts and KPIs share one
 * derivation. LIVE-DATA-1: both lists live in react-query under stable keys, so
 * staleTime and refetch-on-focus reach them; setTasks/setArchivedTasks keep the
 * old updater API but write the query cache.
 */
import { useMemo, useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { queryClient } from '@/lib/queryClient'
import api, { unwrapList } from '@/lib/api'
import { mapTask } from '../data/mapTask'
import type { TaskLookupItem } from '@/context/TaskLookupsContext'
import type { Task, ApiTask } from '@/types/task'

interface UseTasksDataParams {
  showArchived: boolean
  // NUMMER-1: an exact reference-number lookup (T-00042). When set, both fetches
  // send `?ref=` and the server returns just that task (TaskQuery returns early on
  // ref, so no other filter can hide it). Null = the normal free-text page.
  refQuery?: string | null
  // J013-SEARCH-1 (J4): the free-text search term, sent as `?q=` on both fetches so the
  // backend's every-word-matches rule (title, description, linked names) does the
  // searching; null = no search. Never set together with refQuery (the filters hook
  // picks one shape per typed value).
  searchQuery?: string | null
  statuses: TaskLookupItem[]
  priorities: TaskLookupItem[]
  types: TaskLookupItem[]
  statusMeta: (v?: string | null) => TaskLookupItem
  priorityMeta: (v?: string | null) => TaskLookupItem
  typeMeta: (v?: string | null) => TaskLookupItem
  doneStatusValues: string[]
}

// TaskQuery::rules() caps per_page at `between:1,200`. Fixed 2026-08-05 (audit: "rows
// per page niet overal toegepast"): both fetches below used to call GET /tasks with NO
// per_page/page at all, so the controller's own default (25) silently capped the
// active list AND the archived list — and everything derived from them (donuts, KPIs,
// TasksPage's own client-side pageSize slicing) — to at most 25 tasks total (mirrors
// the "84 vs 25" bug useMatches.ts already fixed for matches). Now fetches the FULL
// set via a page loop, safety-capped at 5 pages (1000 rows), same scale as useMatches.
// BE silently clamps per_page via PageSize::from(request, 25, 200) (validation says 500): request the effective cap.
export const TASKS_MAX_PER_PAGE = 200
// Shared prefix of every tasks list key; the KPI/stats query lives under ['tasks','stats'].
export const TASKS_LIST_KEY = ['tasks', 'list'] as const
export const TASKS_STATS_KEY = ['tasks', 'stats'] as const

// LIVE-DATA-1: the KPI row of the tasks page refetches after a create, mark or unmark.
export const invalidateTasksStats = () => { void queryClient.invalidateQueries({ queryKey: TASKS_STATS_KEY }) }
type TaskUpdater = Task[] | ((prev: Task[]) => Task[])
const EMPTY_TASKS: Task[] = []
const TASKS_MAX_PAGES = 5

// Shared page-loop fetch for both the active and archived lists below — an exact
// ?ref= lookup (NUMMER-1) short-circuits to one request (mirrors useMatches.ts).
async function fetchAllTaskPages(baseParams: Record<string, unknown>, ref: string | null, signal: AbortSignal): Promise<ApiTask[]> {
  if (ref) {
    const res = await api.get('/tasks', { params: { ...baseParams, ref }, signal })
    return unwrapList<ApiTask>(res).rows
  }
  const all: ApiTask[] = []
  for (let pageNo = 1; pageNo <= TASKS_MAX_PAGES; pageNo++) {
    const res = await api.get('/tasks', { params: { ...baseParams, per_page: TASKS_MAX_PER_PAGE, page: pageNo }, signal })
    const { rows, lastPage } = unwrapList<ApiTask>(res)
    all.push(...rows)
    if (pageNo >= lastPage) break
  }
  return all
}

// Treat a 404 (endpoint not built yet) as an empty list; every other failure is a real error.
const emptyOn404 = (err: unknown): Task[] => {
  if ((err as { response?: { status?: number } })?.response?.status === 404) return EMPTY_TASKS
  throw err
}

// Data layer for TasksPage (see the module doc above): loads the active list, lazily loads archived tasks while that toggle is on, and decorates every row with its lookup label/colour.
export function useTasksData({
  showArchived, refQuery = null, searchQuery = null, statuses, priorities, types, statusMeta, priorityMeta, typeMeta, doneStatusValues,
}: UseTasksDataParams) {
  // The list is fetched whole (page loop), so the key carries the server filters only;
  // memoised so the cache-writing setters below depend on the key itself.
  const activeKey = useMemo(() => [...TASKS_LIST_KEY, 'active', refQuery, searchQuery], [refQuery, searchQuery])
  const archivedKey = useMemo(() => [...TASKS_LIST_KEY, 'archived', refQuery, searchQuery], [refQuery, searchQuery])

  // NUMMER-1: `?ref=` narrows to one task; otherwise the full set, narrowed by `?q=` (J4).
  const activeQuery = useQuery({
    queryKey: activeKey,
    queryFn: ({ signal }) => fetchAllTaskPages(searchQuery ? { q: searchQuery } : {}, refQuery, signal)
      .then(rows => rows.map(mapTask)).catch(emptyOn404),
  }, queryClient)

  // Archived (soft-deleted) tasks, fetched lazily while the toggle is on (?archived=1).
  const archivedQuery = useQuery({
    queryKey: archivedKey,
    enabled: showArchived,
    queryFn: ({ signal }) => fetchAllTaskPages(searchQuery ? { archived: 1, q: searchQuery } : { archived: 1 }, refQuery, signal)
      .then(rows => rows.map(mapTask).map(x => ({ ...x, archived: true })))
      .catch(emptyOn404),
  }, queryClient)

  const tasks = activeQuery.data ?? EMPTY_TASKS
  const archivedTasks = archivedQuery.data ?? EMPTY_TASKS

  // Keep the setState-style updater API the mutation hooks use, backed by the query cache.
  const setTasks = useCallback((updater: TaskUpdater) => {
    queryClient.setQueryData<Task[]>(activeKey, prev => (typeof updater === 'function' ? updater(prev ?? EMPTY_TASKS) : updater))
  }, [activeKey])
  const setArchivedTasks = useCallback((updater: TaskUpdater) => {
    queryClient.setQueryData<Task[]>(archivedKey, prev => (typeof updater === 'function' ? updater(prev ?? EMPTY_TASKS) : updater))
  }, [archivedKey])

  // Resolve a task's status/type/priority label+colour from the lookups (de-hardcoded).
  const decorate = <T extends Task>(task: T): T => {
    const sm = statusMeta(String(task.statusKey)), pm = priorityMeta(String(task.priorityKey)), tm = typeMeta(String(task.typeKey))
    return { ...task,
      statusLabel: sm.label, statusColor: sm.color, statusIsDone: doneStatusValues.includes(String(task.statusKey)),
      priorityLabel: pm.label, priorityColor: pm.color,
      typeLabel: tm.label, typeColor: tm.color } as T
  }

  // All tasks decorated with their lookup labels/colours — the basis for KPIs/donuts/view.
  const all = useMemo(() => (showArchived ? archivedTasks : tasks).map(decorate), [tasks, archivedTasks, showArchived, statuses, priorities, types]) // eslint-disable-line react-hooks/exhaustive-deps

  // The view-relevant error/loading: whichever fetch backs the CURRENT toggle state.
  const visibleError = showArchived ? archivedQuery.isError : activeQuery.isError
  const visibleLoading = showArchived ? archivedQuery.isLoading : activeQuery.isLoading

  return { tasks, setTasks, archivedTasks, setArchivedTasks, loading: visibleLoading, error: visibleError, archivedError: archivedQuery.isError, all, decorate }
}
