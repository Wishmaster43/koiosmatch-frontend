import { describe, it, expect, vi, afterEach } from 'vitest'
import { pollWithBackoff } from './pollWithBackoff'

afterEach(() => vi.useRealTimers())

describe('pollWithBackoff', () => {
  it('resolves true on the step that lands and stops polling', async () => {
    vi.useFakeTimers()
    const step = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const p = pollWithBackoff([10, 20, 30], step, () => true)
    await vi.advanceTimersByTimeAsync(10)
    expect(step).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(20)
    await expect(p).resolves.toBe(true)
    expect(step).toHaveBeenCalledTimes(2)
  })

  it('resolves false when the delays run out', async () => {
    vi.useFakeTimers()
    const step = vi.fn().mockResolvedValue(false)
    const p = pollWithBackoff([5, 5], step, () => true)
    await vi.advanceTimersByTimeAsync(10)
    await expect(p).resolves.toBe(false)
    expect(step).toHaveBeenCalledTimes(2)
  })

  it('stops without calling step when the owner is no longer alive', async () => {
    vi.useFakeTimers()
    const step = vi.fn().mockResolvedValue(true)
    const p = pollWithBackoff([5, 5], step, () => false)
    await vi.advanceTimersByTimeAsync(5)
    await expect(p).resolves.toBe(false)
    expect(step).not.toHaveBeenCalled()
  })
})
