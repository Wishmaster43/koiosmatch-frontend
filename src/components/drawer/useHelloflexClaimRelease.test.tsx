/**
 * useHelloflexClaimRelease (HF-CLAIM-RELEASE-1): the request is asserted on the seam (route, body, per-click
 * Idempotency-Key, quiet 409/422), a 200 toasts done and runs the caller's refetch, a coded 409 renders the
 * FE sentence key and never the server prose, an uncoded failure falls back to releaseClaimFailed, a missing
 * route is a no-op, and two clicks carry two different keys (SHARED-UNIT-TEST-1, REQUEST-ASSERT-1).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import api from '@/lib/api'
import { useHelloflexClaimRelease } from './useHelloflexClaimRelease'

const mockNotifySuccess = vi.fn()
const mockNotifyError = vi.fn()
const mockNotify = vi.fn()
vi.mock('@/lib/api', () => ({ default: { post: vi.fn() } }))
vi.mock('@/lib/notify', () => ({
  notify: (...a: unknown[]) => mockNotify(...a),
  notifySuccess: (...a: unknown[]) => mockNotifySuccess(...a),
  notifyError: (...a: unknown[]) => mockNotifyError(...a),
}))
const mockPost = vi.mocked(api.post)
// Key echo, the house test idiom: the hook passes keys through, never copy.
const t = ((k: string) => k) as Parameters<typeof useHelloflexClaimRelease>[1]
const URL = '/candidates/5/helloflex-claim/release'

afterEach(() => vi.clearAllMocks())

describe('useHelloflexClaimRelease', () => {
  it('POSTs {confirm: true} with a per-click Idempotency-Key and quiet 409/422, toasts done and refetches', async () => {
    mockPost.mockResolvedValue({ data: { released: true } })
    const onReleased = vi.fn().mockResolvedValue(undefined)
    const { result } = renderHook(() => useHelloflexClaimRelease(URL, t, onReleased))
    await act(() => result.current.release())
    expect(mockPost).toHaveBeenCalledWith(URL, { confirm: true }, expect.objectContaining({
      quietStatuses: [409, 422], headers: expect.objectContaining({ 'Idempotency-Key': expect.any(String) }),
    }))
    expect(mockNotifySuccess).toHaveBeenCalledWith('backofficeLinks.helloflex.releaseClaimDone')
    expect(onReleased).toHaveBeenCalledTimes(1)
    expect(result.current.releasing).toBe(false)
  })

  it('renders the code key of a 409 refusal, never the server sentence, and skips the refetch', async () => {
    mockPost.mockRejectedValue({ response: { status: 409, data: { code: 'helloflex_claim_absent', message: 'server prose' } } })
    const onReleased = vi.fn()
    const { result } = renderHook(() => useHelloflexClaimRelease(URL, t, onReleased))
    await act(() => result.current.release())
    expect(mockNotifyError).toHaveBeenCalledWith('errors.helloflexClaimAbsent')
    expect(mockNotifyError).not.toHaveBeenCalledWith('server prose')
    expect(mockNotifySuccess).not.toHaveBeenCalled()
    expect(onReleased).not.toHaveBeenCalled()
  })

  it('falls back to releaseClaimFailed on an uncoded failure without a message', async () => {
    mockPost.mockRejectedValue({ response: { status: 500, data: {} } })
    const { result } = renderHook(() => useHelloflexClaimRelease(URL, t, vi.fn()))
    await act(() => result.current.release())
    expect(mockNotifyError).toHaveBeenCalledWith('backofficeLinks.helloflex.releaseClaimFailed')
  })

  it('is a no-op without a release route', async () => {
    const { result } = renderHook(() => useHelloflexClaimRelease(undefined, t, vi.fn()))
    await act(() => result.current.release())
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('sends a fresh Idempotency-Key per click', async () => {
    mockPost.mockResolvedValue({ data: { released: true } })
    const { result } = renderHook(() => useHelloflexClaimRelease(URL, t, vi.fn()))
    await act(() => result.current.release())
    await act(() => result.current.release())
    const keys = mockPost.mock.calls.map(c => (c[2] as { headers: Record<string, string> }).headers['Idempotency-Key'])
    expect(keys).toHaveLength(2)
    expect(keys[0]).not.toBe(keys[1])
  })
})
