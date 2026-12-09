/**
 * useSmSync — GEO-POLL-1 regression: a queued sync (202) must not rely on ONE
 * fixed-delay refetch. It re-checks the sync-sources query on a backoff schedule
 * until the cached snapshot actually changes (the job landed), and stops polling
 * once it does — never an unbounded interval, never a single-shot timer.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useSmSync } from './useSmSync'
import api from '@/lib/api'

vi.mock('@/lib/api', () => ({ default: { post: vi.fn() } }))
const mockedPost = vi.mocked(api.post)

const SYNC_KEY = ['dashboard', 'sync-sources']

// Counts the dashboard-prefixed invalidations (post-queue sweep + one per poll tick + landing sweep).
type Spy = { mock: { calls: unknown[][] } }
const dashCalls = (spy: Spy) => spy.mock.calls.filter(c => (c[0] as { queryKey: string[] }).queryKey[0] === 'dashboard').length

// Fresh QueryClient per test — no cross-test cache bleed.
function makeWrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

describe('useSmSync · backoff poll', () => {
  it('keeps re-checking sync-sources on a backoff schedule while the snapshot is unchanged', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(SYNC_KEY, [{ system: 'shiftmanager', last_synced_at: 'before' }])
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')
    mockedPost.mockResolvedValue({ data: { queued: [], last_synced_at: 'before' } })

    const { result } = renderHook(() => useSmSync(), { wrapper: makeWrapper(client) })
    await act(async () => { await result.current.sync('c1') })
    expect(mockedPost).toHaveBeenCalledWith('/sm_reports/sync', { connection_id: 'c1', scope: undefined })
    // The immediate post-queue invalidation.
    expect(dashCalls(invalidateSpy)).toBe(1)

    // First backoff step (5s): snapshot still unchanged, so it schedules another check.
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(dashCalls(invalidateSpy)).toBe(2)

    // Second backoff step (5s): still unchanged.
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(dashCalls(invalidateSpy)).toBe(3)
  })

  it('stops polling once the sync-sources snapshot actually changes', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(SYNC_KEY, [{ system: 'shiftmanager', last_synced_at: 'before' }])
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')
    mockedPost.mockResolvedValue({ data: { queued: [], last_synced_at: 'before' } })

    const { result } = renderHook(() => useSmSync(), { wrapper: makeWrapper(client) })
    await act(async () => { await result.current.sync('c1') })
    expect(dashCalls(invalidateSpy)).toBe(1)

    // The job lands: the cache now carries a fresher last_synced_at.
    client.setQueryData(SYNC_KEY, [{ system: 'shiftmanager', last_synced_at: 'after' }])

    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(dashCalls(invalidateSpy)).toBe(3) // the landing check + the landing sweep

    // No further checks scheduled once landed.
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
    expect(dashCalls(invalidateSpy)).toBe(3)
  })

  it('cancels the in-flight poll when a new sync starts', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(SYNC_KEY, [{ system: 'shiftmanager', last_synced_at: 'before' }])
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')
    mockedPost.mockResolvedValue({ data: { queued: [], last_synced_at: 'before' } })

    const { result } = renderHook(() => useSmSync(), { wrapper: makeWrapper(client) })
    await act(async () => { await result.current.sync('c1') })
    await act(async () => { await result.current.sync('c1') }) // fires again before the old poll would land
    const countAfterSecondSync = dashCalls(invalidateSpy)

    // The stale generation's would-be tick must never fire on top of the fresh one.
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(dashCalls(invalidateSpy)).toBe(countAfterSecondSync + 1)
  })

  // N007-POINT3-FIX-1: the button-facing "done state" flag — true right after the
  // 202, cleared only once the poll actually sees the landed snapshot.
  it('keeps awaitingSnapshot true from the 202 until the poll sees the landed snapshot', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(SYNC_KEY, [{ system: 'shiftmanager', last_synced_at: 'before' }])
    mockedPost.mockResolvedValue({ data: { queued: [], last_synced_at: 'before' } })

    const { result } = renderHook(() => useSmSync(), { wrapper: makeWrapper(client) })
    await act(async () => { await result.current.sync('c1') })
    expect(result.current.awaitingSnapshot).toBe(true)

    // Still unchanged after one backoff step — stays true.
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(result.current.awaitingSnapshot).toBe(true)
    expect(mockedPost).toHaveBeenCalledTimes(1) // a repeat click would call sync() again; the button itself blocks it via the flag

    // The job lands — flag clears.
    client.setQueryData(SYNC_KEY, [{ system: 'shiftmanager', last_synced_at: 'after' }])
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(result.current.awaitingSnapshot).toBe(false)
  })

  it('clears awaitingSnapshot on a 429/error response (no poll started)', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    mockedPost.mockRejectedValue({ response: { status: 429, data: { retry_after: 30 } } })

    const { result } = renderHook(() => useSmSync(), { wrapper: makeWrapper(client) })
    await act(async () => { await result.current.sync('c1') })
    expect(result.current.awaitingSnapshot).toBe(false)
  })

  it('surfaces a throttled (429) result without starting a poll', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')
    mockedPost.mockRejectedValue({ response: { status: 429, data: { retry_after: 30 } } })

    const { result } = renderHook(() => useSmSync(), { wrapper: makeWrapper(client) })
    await act(async () => { await result.current.sync('c1') })
    expect(result.current.result).toEqual({ kind: 'throttled', retryAfter: 30 })
    expect(invalidateSpy).not.toHaveBeenCalled()
  })

  // #111: the request body carries the chosen scope.
  it('posts the explicit scope in the body', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    mockedPost.mockResolvedValue({ data: {} })
    const { result } = renderHook(() => useSmSync(), { wrapper: makeWrapper(client) })
    await act(async () => { await result.current.sync('c1', 'candidates' as never) })
    expect(mockedPost).toHaveBeenCalledWith('/sm_reports/sync', { connection_id: 'c1', scope: 'candidates' })
  })

  it('maps the 422 to the translated unknownConnection reason without polling or server prose', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')
    mockedPost.mockRejectedValue({ response: { status: 422, data: { errors: { connection_id: ['Onbekend of niet-actief'] }, message: 'x' } } })
    const { result } = renderHook(() => useSmSync(), { wrapper: makeWrapper(client) })
    await act(async () => { await result.current.sync('c1') })
    expect(result.current.result).toEqual({ kind: 'error', reason: 'unknownConnection' })
    expect(result.current.awaitingSnapshot).toBe(false)
    expect(invalidateSpy).not.toHaveBeenCalled()
  })

  // CONTRACT-SMALL-1: the coded 422 maps on the code; a different code is a generic failure.
  it('maps the sm_connection_unavailable code to unknownConnection', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    mockedPost.mockRejectedValue({ response: { status: 422, data: { code: 'sm_connection_unavailable', message: 'x', errors: { connection_id: ['x'] } } } })
    const { result } = renderHook(() => useSmSync(), { wrapper: makeWrapper(client) })
    await act(async () => { await result.current.sync('c1') })
    expect(result.current.result).toEqual({ kind: 'error', reason: 'unknownConnection' })
  })

  it('maps an unrelated code on a 422 to the generic failed reason', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    mockedPost.mockRejectedValue({ response: { status: 422, data: { code: 'something_else', message: 'x' } } })
    const { result } = renderHook(() => useSmSync(), { wrapper: makeWrapper(client) })
    await act(async () => { await result.current.sync('c1') })
    expect(result.current.result).toEqual({ kind: 'error', reason: 'failed' })
  })

  it('maps a 500 to the generic failed reason, never the server message', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    mockedPost.mockRejectedValue({ response: { status: 500, data: { message: 'server broke' } } })
    const { result } = renderHook(() => useSmSync(), { wrapper: makeWrapper(client) })
    await act(async () => { await result.current.sync('c1') })
    expect(result.current.result).toEqual({ kind: 'error', reason: 'failed' })
  })

  // SM-MANUAL-SYNC-GATE-1: the coded cooldown 429 carries the moment and refreshes sync-sources.
  it('maps a sm_sync_cooldown 429 to a cooldown result and invalidates sync-sources', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')
    mockedPost.mockRejectedValue({ response: { status: 429, data: { code: 'sm_sync_cooldown', retry_after: 600, next_allowed_at: '2026-12-10T10:00:00+01:00' } } })
    const { result } = renderHook(() => useSmSync(), { wrapper: makeWrapper(client) })
    await act(async () => { await result.current.sync('c1') })
    expect(result.current.result).toEqual({ kind: 'cooldown', nextAllowedAt: '2026-12-10T10:00:00+01:00' })
    expect(result.current.awaitingSnapshot).toBe(false)
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['dashboard', 'sync-sources'] })
  })

  it('keeps a 429 with another code on the throttled result', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    mockedPost.mockRejectedValue({ response: { status: 429, data: { code: 'other', retry_after: 30, next_allowed_at: '2026-12-10T10:00:00+01:00' } } })
    const { result } = renderHook(() => useSmSync(), { wrapper: makeWrapper(client) })
    await act(async () => { await result.current.sync('c1') })
    expect(result.current.result).toEqual({ kind: 'throttled', retryAfter: 30 })
  })
})
