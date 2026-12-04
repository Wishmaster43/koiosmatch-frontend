/**
 * useTimedFlag: raise → on, falls back after ms, re-raise extends, lower drops at once, and an
 * unmount leaves NO pending timer (the regression behind the CI red of 03-12).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useTimedFlag } from './useTimedFlag'

afterEach(() => vi.useRealTimers())

describe('useTimedFlag', () => {
  it('starts off, is on after raise and falls back after ms', () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useTimedFlag(2000))
    expect(result.current[0]).toBe(false)
    act(() => result.current[1]())
    expect(result.current[0]).toBe(true)
    act(() => { vi.advanceTimersByTime(1999) })
    expect(result.current[0]).toBe(true)
    act(() => { vi.advanceTimersByTime(1) })
    expect(result.current[0]).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('a second raise within the window extends it instead of ending early', () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useTimedFlag(2000))
    act(() => result.current[1]())
    act(() => { vi.advanceTimersByTime(1500) })
    act(() => result.current[1]())
    act(() => { vi.advanceTimersByTime(1500) })
    expect(result.current[0]).toBe(true)
    expect(vi.getTimerCount()).toBe(1)
    act(() => { vi.advanceTimersByTime(500) })
    expect(result.current[0]).toBe(false)
  })

  it('lower drops the flag at once and cancels the pending fall-back', () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useTimedFlag(2000))
    act(() => result.current[1]())
    act(() => result.current[2]())
    expect(result.current[0]).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  // The regression: a raise followed by an unmount must leave nothing that fires later.
  it('unmount clears the pending timer so nothing updates state afterwards', () => {
    vi.useFakeTimers()
    const { result, unmount } = renderHook(() => useTimedFlag(2000))
    act(() => result.current[1]())
    expect(vi.getTimerCount()).toBe(1)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
    expect(() => vi.advanceTimersByTime(5000)).not.toThrow()
  })
})
