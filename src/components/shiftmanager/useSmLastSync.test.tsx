/**
 * useSmLastSync.test: pickSyncStamp chooses the kind's own stamp only when the server sends the
 * per-kind map (SM-SYNC-KIND-STAMP-1), and useSmSyncSource reads GET /dashboard once and picks
 * the Shiftmanager entry with its additive cooldown fields (SM-MANUAL-SYNC-GATE-1).
 */
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ReactNode } from 'react'
import { heavyGet } from '@/lib/heavyGet'
import { pickSyncStamp, useSmSyncSource, useSmLastSync, useSmKindStamp } from './useSmLastSync'

vi.mock('@/lib/heavyGet', () => ({ heavyGet: vi.fn() }))

// heavyGet resolves an AxiosResponse; these tests only read `data`.
const resp = (data: unknown) => ({ data } as Awaited<ReturnType<typeof heavyGet>>)

const SOURCE = { system: 'shiftmanager', label: 'Shiftmanager', last_synced_at: '2026-12-09T10:00:00Z', next_allowed_at: '2026-12-09T10:15:00Z', last_manual_sync_at: '2026-12-09T10:00:00Z' }

// A fresh client per test so one test's cached list never leaks into the next.
const wrap = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

beforeEach(() => { vi.mocked(heavyGet).mockReset() })

describe('pickSyncStamp', () => {
  it('takes the kind\'s own stamp when the per-kind map is present, also when that kind is null', () => {
    const src = { ...SOURCE, last_synced_by_kind: { candidates: '2026-12-09T09:00:00Z', customers: null } }
    expect(pickSyncStamp(src, 'candidates')).toEqual({ at: '2026-12-09T09:00:00Z', perKind: true })
    expect(pickSyncStamp(src, 'customers')).toEqual({ at: null, perKind: true })
    expect(pickSyncStamp(src, 'shifts')).toEqual({ at: null, perKind: true })
  })

  it('falls back to the connection stamp without a per-kind map or without a kind', () => {
    expect(pickSyncStamp(SOURCE, 'shifts')).toEqual({ at: '2026-12-09T10:00:00Z', perKind: false })
    expect(pickSyncStamp({ ...SOURCE, last_synced_by_kind: null }, 'shifts')).toEqual({ at: '2026-12-09T10:00:00Z', perKind: false })
    expect(pickSyncStamp(SOURCE)).toEqual({ at: '2026-12-09T10:00:00Z', perKind: false })
    expect(pickSyncStamp(null, 'candidates')).toEqual({ at: null, perKind: false })
  })
})

describe('useSmSyncSource', () => {
  it('reads GET /dashboard with the abort signal and picks the Shiftmanager entry with its cooldown fields', async () => {
    vi.mocked(heavyGet).mockResolvedValue(resp({ sync_sources: [{ system: 'helloflex', label: 'HelloFlex' }, SOURCE] }))
    const { result } = renderHook(() => useSmSyncSource(), { wrapper: wrap() })
    await waitFor(() => expect(result.current).not.toBeNull())
    expect(vi.mocked(heavyGet)).toHaveBeenCalledWith('/dashboard', { signal: expect.any(AbortSignal) })
    expect(result.current).toEqual(SOURCE)
  })

  it('serves the kind stamp and the plain stamp from the same cached list', async () => {
    vi.mocked(heavyGet).mockResolvedValue(resp({ sync_sources: [{ ...SOURCE, last_synced_by_kind: { shifts: '2026-12-09T08:00:00Z' } }] }))
    const wrapper = wrap()
    const kind = renderHook(() => useSmKindStamp('shifts'), { wrapper })
    const plain = renderHook(() => useSmLastSync(true, 'shifts'), { wrapper })
    await waitFor(() => expect(kind.result.current.at).toBe('2026-12-09T08:00:00Z'))
    expect(kind.result.current.perKind).toBe(true)
    expect(plain.result.current).toBe('2026-12-09T08:00:00Z')
    expect(vi.mocked(heavyGet)).toHaveBeenCalledTimes(1)
  })
})
