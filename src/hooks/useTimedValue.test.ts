/**
 * useTimedValue: show → value, falls back to null after ms, re-show replaces and extends, clear drops
 * at once, and an unmount leaves NO pending timer (TEARDOWN-TIMER-1).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useTimedValue } from './useTimedValue'

afterEach(() => vi.useRealTimers())

describe('useTimedValue', () => {
  it('starts null, holds the shown value and falls back to null after ms', () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useTimedValue<string>(2000))
    expect(result.current[0]).toBeNull()
    act(() => result.current[1]('tok-1'))
    expect(result.current[0]).toBe('tok-1')
    act(() => { vi.advanceTimersByTime(1999) })
    expect(result.current[0]).toBe('tok-1')
    act(() => { vi.advanceTimersByTime(1) })
    expect(result.current[0]).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('a second show within the window replaces the value and extends the window', () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useTimedValue<string>(2000))
    act(() => result.current[1]('a'))
    act(() => { vi.advanceTimersByTime(1500) })
    act(() => result.current[1]('b'))
    act(() => { vi.advanceTimersByTime(1500) })
    expect(result.current[0]).toBe('b')
    expect(vi.getTimerCount()).toBe(1)
    act(() => { vi.advanceTimersByTime(500) })
    expect(result.current[0]).toBeNull()
  })

  it('clear drops the value at once and cancels the pending fall-back', () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useTimedValue<number>(2000))
    act(() => result.current[1](7))
    act(() => result.current[2]())
    expect(result.current[0]).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('unmount clears the pending timer so nothing updates state afterwards', () => {
    vi.useFakeTimers()
    const { result, unmount } = renderHook(() => useTimedValue<string>(2000))
    act(() => result.current[1]('x'))
    expect(vi.getTimerCount()).toBe(1)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
    expect(() => vi.advanceTimersByTime(5000)).not.toThrow()
  })
})
