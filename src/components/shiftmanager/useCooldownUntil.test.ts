/**
 * useCooldownUntil — flips to false once the moment passes, never ticks without a moment,
 * and clears its interval on unmount.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useCooldownUntil } from './useCooldownUntil'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-10T10:00:00Z')) })
afterEach(() => { vi.useRealTimers() })

describe('useCooldownUntil', () => {
  it('is true for a future moment and false after it passes', () => {
    const { result } = renderHook(() => useCooldownUntil('2026-12-10T10:01:00Z'))
    expect(result.current).toBe(true)
    act(() => { vi.advanceTimersByTime(90_000) })
    expect(result.current).toBe(false)
  })

  it('is false for null, undefined and a past moment, and starts no interval for null', () => {
    expect(renderHook(() => useCooldownUntil(null)).result.current).toBe(false)
    expect(renderHook(() => useCooldownUntil(undefined)).result.current).toBe(false)
    expect(renderHook(() => useCooldownUntil('2026-12-10T09:00:00Z')).result.current).toBe(false)
    expect(vi.getTimerCount()).toBe(1) // only the past-moment hook ticks
  })

  it('re-evaluates at once when the moment changes', () => {
    const { result, rerender } = renderHook(({ iso }) => useCooldownUntil(iso), { initialProps: { iso: '2026-12-10T10:05:00Z' as string | null } })
    expect(result.current).toBe(true)
    rerender({ iso: null })
    expect(result.current).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('clears the interval on unmount', () => {
    const { unmount } = renderHook(() => useCooldownUntil('2026-12-10T10:05:00Z'))
    expect(vi.getTimerCount()).toBe(1)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
