/**
 * useTaskDrawerActions test kit: the fixtures and the real-state harness shared by
 * useTaskDrawerActions.test.ts and useTaskDrawerActions.liveData.test.ts (SIZE-TRIGGER-1
 * split, 04-12). Not a test file itself (no .test. in the name).
 */
import { renderHook, act } from '@testing-library/react'
import { useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { useTaskDrawerActions } from './useTaskDrawerActions'
import type { Task, TaskDetail } from '@/types/task'

// Key-echo translator: every assertion reads the key, never a sentence.
export const t = ((k: string) => k) as unknown as import('i18next').TFunction

// A real-timer tick, wrapped in act(): lets useTaskLookupIds' Promise.all().then()
// chain (and the resulting state update) fully settle before a test dispatches an
// update — waiting only for the GET calls themselves is one microtask hop too early
// (mirrors useTaskBulkActions.test.ts / TasksBoard.test.tsx's identical idiom).
export const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)) })

// Minimal Task fixture — only the fields the mutations under test read/write.
export const task = (overrides: Partial<Task> = {}): Task => ({
  id: 't1', title: 'Task', typeKey: 'call', typeLabel: '', typeColor: null,
  statusKey: 'todo', statusLabel: '', statusColor: null, statusIsDone: false,
  priorityKey: 'normal', priorityLabel: '', priorityColor: null,
  assigneeId: null, assignee: null, owner: { name: '' }, due: '', dueTime: '', completedAt: '',
  tags: [], links: [], linkLabel: '', commentCount: 0, createdAt: '', archived: false, archivedAt: null,
  ...overrides,
} as Task)

export const taskDetail = (overrides: Partial<TaskDetail> = {}): TaskDetail => ({
  ...task(overrides), description: '', comments: [], activity: [], customFields: {},
  ...overrides,
} as TaskDetail)

// Harness with real state so the optimistic write → revert-on-failure is observable
// (mirrors useApplicationDrawerActions.test.ts's harness).
export function harness(initialTasks: Task[]) {
  return renderHook(() => {
    const [tasks, setTasks] = useState<Task[]>(initialTasks)
    const [archivedTasks, setArchivedTasks] = useState<Task[]>([])
    const actions = useTaskDrawerActions({
      setTasks: setTasks as Dispatch<SetStateAction<Task[]>>, archivedTasks, setArchivedTasks, decorate: x => x, t,
    })
    return { tasks, actions }
  })
}
