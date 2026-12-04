import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useSettingsSectionState } from './useSettingsSectionState'

describe('useSettingsSectionState', () => {
  afterEach(() => vi.useRealTimers())

  it('starts loading, not saved/saving/errored, at reloadKey 0', () => {
    const { result } = renderHook(() => useSettingsSectionState())
    expect(result.current.loading).toBe(true)
    expect(result.current.saved).toBe(false)
    expect(result.current.saving).toBe(false)
    expect(result.current.loadError).toBe(false)
    expect(result.current.reloadKey).toBe(0)
  })

  it('each setter flips its own flag independently, and the saved flash drops by itself', () => {
    vi.useFakeTimers()
    const { result, unmount } = renderHook(() => useSettingsSectionState())
    act(() => {
      result.current.setLoading(false)
      result.current.flashSaved()
      result.current.setSaving(true)
      result.current.setLoadError(true)
      result.current.setReloadKey(n => n + 1)
    })
    expect(result.current.loading).toBe(false)
    expect(result.current.saved).toBe(true)
    expect(result.current.saving).toBe(true)
    expect(result.current.loadError).toBe(true)
    expect(result.current.reloadKey).toBe(1)
    // TEARDOWN-TIMER-1: the flash falls back after 2 s and an unmount leaves no pending timer.
    act(() => { vi.advanceTimersByTime(2000) })
    expect(result.current.saved).toBe(false)
    act(() => { result.current.flashSaved() })
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
