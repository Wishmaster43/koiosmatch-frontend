/**
 * useOutreachCampaigns — LIVE-DATA-1: the list lives in react-query under a stable
 * key; asserts the request (route + params) and that add/patch/drop edit the cache.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import api from '@/lib/api'
import { queryClient } from '@/lib/queryClient'
import { useOutreachCampaigns, OUTREACH_LIST_KEY } from './useOutreachCampaigns'
import { invalidateOutreachStats, OUTREACH_STATS_KEY } from './useOutreachFleetStats'

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return { ...actual, default: { get: vi.fn() } }
})

beforeEach(() => { vi.clearAllMocks(); queryClient.clear() })

describe('useOutreachCampaigns · request + cache edits', () => {
  it('requests GET /outreach-campaigns with per_page/page and patches the row in the cache', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { data: [{ id: 'c1', name: 'A', status: 'draft' }], meta: { last_page: 1 } } })
    const { result } = renderHook(() => useOutreachCampaigns())
    await waitFor(() => expect(result.current.campaigns).toHaveLength(1))
    expect(api.get).toHaveBeenCalledWith('/outreach-campaigns', expect.objectContaining({ params: { per_page: 100, page: 1 } }))
    act(() => result.current.patch('c1', { status: 'active' }))
    expect(queryClient.getQueryData<{ status: string }[]>(OUTREACH_LIST_KEY)?.[0].status).toBe('active')
    act(() => result.current.add({ id: 'c2', name: 'B' }))
    await waitFor(() => expect(result.current.campaigns.map((c) => c.id)).toEqual(['c2', 'c1']))
    act(() => result.current.drop('c1'))
    await waitFor(() => expect(result.current.campaigns.map((c) => c.id)).toEqual(['c2']))
  })

  it('invalidateOutreachStats invalidates exactly the fleet stats key', () => {
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    invalidateOutreachStats()
    expect(spy).toHaveBeenCalledWith({ queryKey: OUTREACH_STATS_KEY })
  })
})
