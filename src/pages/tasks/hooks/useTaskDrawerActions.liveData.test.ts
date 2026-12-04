/**
 * useTaskDrawerActions — LIVE-DATA-1 coverage (04-12), split out of useTaskDrawerActions.test.ts
 * (SIZE-TRIGGER-1: that file passed 400 lines with these cases): a KPI-dimension PATCH and a
 * restore invalidate the tasks stats key, a restored row comes back active, and a subtask change
 * re-reads the parent's server tally. Same mock seam and lookup routing as the main suite.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useTaskDrawerActions } from './useTaskDrawerActions'
import { t, flush, task, taskDetail, harness } from './useTaskDrawerActions.testKit'
import api from '@/lib/api'
import { queryClient } from '@/lib/queryClient'
import { TASKS_STATS_KEY } from './useTasksData'
import type { Task } from '@/types/task'
import type { Dispatch, SetStateAction } from 'react'

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...actual, default: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn() } }
})
vi.mock('@/lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }))

const mockedGet   = vi.mocked(api.get)
const mockedPatch = vi.mocked(api.patch)
const mockedPost  = vi.mocked(api.post)

// Route every api.get by URL: the three lookup endpoints useTaskLookupIds resolves
// against answer empty, anything else (the detail fetch) delegates to the test's own stub.
const LOOKUP_URLS = ['/task-types', '/task-statuses', '/task-priorities']
let taskGetImpl: (url: string) => Promise<unknown> = () => Promise.resolve({ data: {} })
beforeEach(() => {
  taskGetImpl = () => Promise.resolve({ data: {} })
  mockedGet.mockImplementation((url: string) => (LOOKUP_URLS.includes(url) ? Promise.resolve({ data: [] }) : taskGetImpl(url)))
})
afterEach(() => vi.clearAllMocks())

// LIVE-DATA-1: single-record mutations refresh the tasks KPI key and keep rows honest.
describe('useTaskDrawerActions · LIVE-DATA-1', () => {
  it('invalidates the tasks stats key after an owner PATCH resolves, and not for a title edit', async () => {
    mockedPatch.mockResolvedValue({})
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    const r = harness([task({ id: 't1' })])
    await flush()
    act(() => { r.result.current.actions.handleUpdate('t1', { title: 'Renamed' }) })
    await flush()
    expect(spy).not.toHaveBeenCalled()
    act(() => { r.result.current.actions.handleUpdate('t1', { assigneeId: 'u1' }) })
    expect(mockedPatch).toHaveBeenLastCalledWith('/tasks/t1', { assignee_id: 'u1' })
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: TASKS_STATS_KEY }))
    spy.mockRestore()
  })

  it('restore POSTs the per-id route, moves the row back as active (never archived) and invalidates stats', async () => {
    mockedPost.mockResolvedValue({ data: { data: { lifecycle: 'archived' } } })
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    const restored: Task[][] = []
    const { result } = renderHook(() => useTaskDrawerActions({
      setTasks: ((u: unknown) => { restored.push(typeof u === 'function' ? (u as (p: Task[]) => Task[])([]) : (u as Task[])) }) as Dispatch<SetStateAction<Task[]>>,
      archivedTasks: [task({ id: 't1', archived: true, lifecycle: 'archived' })], setArchivedTasks: vi.fn(), decorate: x => x, t,
    }))
    await act(async () => { result.current.restoreTask('t1'); await Promise.resolve() })
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: TASKS_STATS_KEY }))
    expect(mockedPost).toHaveBeenCalledWith('/tasks/t1/restore', undefined, expect.anything())
    expect(restored[0][0]).toMatchObject({ id: 't1', archived: false, lifecycle: 'active' })
    spy.mockRestore()
  })

  it('refreshSubtaskProgress GETs the parent and patches row and drawer with the server tally', async () => {
    taskGetImpl = () => Promise.resolve({ data: { data: { id: 't1', title: 'Parent', subtask_progress: { done: 2, total: 3 } } } })
    const r = harness([task({ id: 't1' })])
    await flush()
    act(() => { r.result.current.actions.setSelected(taskDetail({ id: 't1' })) })
    act(() => { r.result.current.actions.refreshSubtaskProgress('t1') })
    await waitFor(() => expect(r.result.current.tasks[0]).toMatchObject({ subtaskProgress: { done: 2, total: 3 } }))
    expect(mockedGet).toHaveBeenCalledWith('/tasks/t1')
    expect(r.result.current.actions.selected?.subtaskProgress).toEqual({ done: 2, total: 3 })
  })
})
