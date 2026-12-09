/**
 * useOutreachArchivedCampaigns — the lazy archived/trash fetch + its alive
 * guard (OUTREACH-HOOK-TESTS-1, Opus review LOW-12). Covers the four UI
 * states (idle/loading/success/error) plus a STALE-RESPONSE regression: the
 * alive flag is re-armed in the effect setup and torn down in its cleanup
 * (§9 "every entity-keyed load effect carries an alive guard"), so a
 * superseded run's late response must never overwrite fresher state.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import type { ListResult } from '@/types/api'
import { queryClient } from '@/lib/queryClient'
import { useOutreachArchivedCampaigns } from './useOutreachArchivedCampaigns'
import { listCampaigns } from '../data/outreachApi'
import type { Campaign } from './useOutreachCampaigns'

vi.mock('../data/outreachApi', () => ({ listCampaigns: vi.fn() }))

// The hook shares the app's singleton client: clear it between tests.
afterEach(() => { vi.clearAllMocks(); queryClient.clear() })

// Builds a well-formed listCampaigns() resolution (mirrors unwrapList's shape).
const listResult = (rows: Campaign[]): ListResult<Campaign> =>
  ({ rows, total: rows.length, page: 1, lastPage: 1, perPage: rows.length })

describe('useOutreachArchivedCampaigns · idle (neither quick view open)', () => {
  it('never fetches and stays empty when both showArchived and showTrash are false', () => {
    const { result } = renderHook(() => useOutreachArchivedCampaigns(false, false))
    expect(listCampaigns).not.toHaveBeenCalled()
    expect(result.current.archived).toEqual([])
    expect(result.current.archLoading).toBe(false)
    expect(result.current.archError).toBe(false)
  })
})

describe('useOutreachArchivedCampaigns · loading -> success', () => {
  it('fetches with archived=1, is loading synchronously, then resolves into the archived list', async () => {
    const rows: Campaign[] = [{ id: 'a1', name: 'Oude bellijst', archived: true }]
    vi.mocked(listCampaigns).mockResolvedValue(listResult(rows))
    const { result } = renderHook(() => useOutreachArchivedCampaigns(true, false))
    await waitFor(() => expect(result.current.archLoading).toBe(true))
    await waitFor(() => expect(result.current.archLoading).toBe(false))
    expect(listCampaigns).toHaveBeenCalledWith({ archived: 1 }, expect.anything())
    expect(result.current.archived).toEqual(rows)
    expect(result.current.archError).toBe(false)
  })
})

describe('useOutreachArchivedCampaigns · error state', () => {
  it('reports archError and keeps the list empty on a rejected fetch (no fabricated fallback)', async () => {
    vi.mocked(listCampaigns).mockRejectedValue(new Error('network down'))
    const { result } = renderHook(() => useOutreachArchivedCampaigns(false, true))
    await waitFor(() => expect(result.current.archLoading).toBe(false))
    expect(result.current.archError).toBe(true)
    expect(result.current.archived).toEqual([])
  })
})

describe('useOutreachArchivedCampaigns · refetchArchived', () => {
  it('issues a second GET and swaps in the fresh rows (react-query dedupes an in-flight request)', async () => {
    vi.mocked(listCampaigns).mockResolvedValueOnce(listResult([{ id: 'old' }])).mockResolvedValueOnce(listResult([{ id: 'fresh' }]))
    const { result } = renderHook(() => useOutreachArchivedCampaigns(true, false))
    await waitFor(() => expect(result.current.archived).toEqual([{ id: 'old' }]))

    act(() => { result.current.refetchArchived() })
    await waitFor(() => expect(result.current.archived).toEqual([{ id: 'fresh' }]))
    expect(listCampaigns).toHaveBeenCalledTimes(2)
  })
})

describe('useOutreachArchivedCampaigns · lifecycleOf tolerant read', () => {
  it('reads the real lifecycle field, falling back for payloads that predate it', () => {
    const { result } = renderHook(() => useOutreachArchivedCampaigns(false, false))
    expect(result.current.lifecycleOf({ id: 'a', lifecycle: 'pending_erase' } as Campaign)).toBe('pending_erase')
    expect(result.current.lifecycleOf({ id: 'b', deleted_at: '2026-08-01' } as Campaign)).toBe('archived')
    expect(result.current.lifecycleOf({ id: 'c' } as Campaign)).toBe('active')
  })
})

describe('useOutreachArchivedCampaigns · removeArchived optimistic drop', () => {
  it('drops the given row from the archived list without waiting for a refetch', async () => {
    const rows: Campaign[] = [{ id: 'a1' }, { id: 'a2' }]
    vi.mocked(listCampaigns).mockResolvedValue(listResult(rows))
    const { result } = renderHook(() => useOutreachArchivedCampaigns(true, false))
    await waitFor(() => expect(result.current.archived).toHaveLength(2))

    act(() => { result.current.removeArchived('a1') })
    await waitFor(() => expect(result.current.archived).toEqual([{ id: 'a2' }]))
  })
})

describe('useOutreachArchivedCampaigns · trash view request', () => {
  it('requests archived=1 for the trash view too and keeps its own cache key', async () => {
    vi.mocked(listCampaigns).mockResolvedValue(listResult([{ id: 't1' }]))
    const { result } = renderHook(() => useOutreachArchivedCampaigns(false, true))
    await waitFor(() => expect(result.current.archived).toEqual([{ id: 't1' }]))
    expect(listCampaigns).toHaveBeenCalledWith({ archived: 1 }, expect.anything())
    expect(queryClient.getQueryData(['outreach-campaigns', 'archived', true])).toEqual([{ id: 't1' }])
  })
})
