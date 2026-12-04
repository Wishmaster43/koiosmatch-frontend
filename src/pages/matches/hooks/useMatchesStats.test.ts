/**
 * useMatchesStats — MATCH-APPROVAL-QUICKVIEW: the 'Te beoordelen' KPI tile's
 * server-aggregated count (GET /matches/stats.pending_approval), decoupled from
 * whatever `rows` the quick-view toggle has narrowed to (§13: assert the request).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useMatchesStats, invalidateMatchesStats, MATCHES_STATS_KEY } from './useMatchesStats'
import { queryClient } from '@/lib/queryClient'
import api from '@/lib/api'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn() } }))
const mockedGet = vi.mocked(api.get)

afterEach(() => { vi.clearAllMocks(); queryClient.clear() })

describe('useMatchesStats', () => {
  it('reads pending_approval off GET /matches/stats', async () => {
    mockedGet.mockResolvedValue({ data: { total: 5, pending_approval: 3, by_origin: { direct: 5, application: 0 } } })
    const { result } = renderHook(() => useMatchesStats())
    await waitFor(() => expect(result.current.pendingApproval).toBe(3))
    expect(mockedGet).toHaveBeenCalledWith('/matches/stats', expect.objectContaining({ params: {} }))
  })

  it('sends include_archived: 1 when the archived/trash view is on, never approval_status', async () => {
    mockedGet.mockResolvedValue({ data: { total: 0, pending_approval: 0, by_origin: { direct: 0, application: 0 } } })
    renderHook(() => useMatchesStats(true))
    await waitFor(() => expect(mockedGet).toHaveBeenCalled())
    expect(mockedGet).toHaveBeenCalledWith('/matches/stats', expect.objectContaining({ params: { include_archived: 1 } }))
  })

  it('stays null (never a fabricated 0) and reports the error on a failing/missing endpoint (§3)', async () => {
    const err = new Error('404')
    mockedGet.mockRejectedValue(err)
    const { result } = renderHook(() => useMatchesStats())
    await waitFor(() => expect(mockedGet).toHaveBeenCalled())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.pendingApproval).toBeNull()
    expect(result.current.error).toBe(err)
  })

  it('is loading before the fetch resolves', () => {
    mockedGet.mockReturnValue(new Promise(() => {}))
    const { result } = renderHook(() => useMatchesStats())
    expect(result.current.loading).toBe(true)
    expect(result.current.pendingApproval).toBeNull()
  })

  it('refetches the stats when invalidateMatchesStats runs (exact key)', async () => {
    mockedGet.mockResolvedValue({ data: { total: 1, pending_approval: 1, by_origin: { direct: 1, application: 0 } } })
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    renderHook(() => useMatchesStats(false))
    await waitFor(() => expect(mockedGet).toHaveBeenCalledTimes(1))
    await invalidateMatchesStats()
    expect(spy).toHaveBeenCalledWith({ queryKey: MATCHES_STATS_KEY })
    await waitFor(() => expect(mockedGet).toHaveBeenCalledTimes(2))
  })
})
