/**
 * useTimedFlag: a boolean that is raised and falls back to false after `ms`, with the pending timer
 * cleared on unmount. Replaces the bare `setX(true); setTimeout(() => setX(false), ms)` pair whose
 * timer outlived its component and updated state on a torn-down tree (CI red on b7fe1367a, 03-12:
 * vitest 5 reported that late setState as an unhandled "window is not defined"). The boolean face of
 * useTimedValue, so there is ONE timer implementation.
 */
import { useCallback } from 'react'
import { useTimedValue } from './useTimedValue'

// [flag, raise, lower]: raise flips the flag on and (re)arms the fall-back; lower drops it at once.
export type TimedFlag = [boolean, () => void, () => void]

export function useTimedFlag(ms: number): TimedFlag {
  const [value, show, clear] = useTimedValue<true>(ms)
  // Raise the flag; a second raise within `ms` extends the window.
  const raise = useCallback(() => show(true), [show])
  return [value === true, raise, clear]
}
