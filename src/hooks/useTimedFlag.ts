/**
 * useTimedFlag: a boolean that is raised and falls back to false after `ms`, with the
 * pending timer cleared on unmount. Replaces the bare `setX(true); setTimeout(() => setX(false), ms)`
 * pair whose timer outlived its component and updated state on a torn-down tree (CI red on
 * b7fe1367a, 03-12: vitest 5 reported that late setState as an unhandled "window is not defined").
 */
import { useCallback, useEffect, useRef, useState } from 'react'

// [flag, raise, lower]: raise flips the flag on and (re)arms the fall-back; lower drops it at once.
export type TimedFlag = [boolean, () => void, () => void]

export function useTimedFlag(ms: number): TimedFlag {
  const [on, setOn] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Drop a pending fall-back so it can never fire after the component is gone.
  const cancel = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  // Raise the flag and (re)arm the fall-back; a second raise within `ms` extends the window.
  const raise = useCallback(() => {
    cancel()
    setOn(true)
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      setOn(false)
    }, ms)
  }, [cancel, ms])

  // Lower the flag immediately (an edit right after a save).
  const lower = useCallback(() => {
    cancel()
    setOn(false)
  }, [cancel])

  // Unmount clears the pending timer: no state update on an unmounted tree.
  useEffect(() => cancel, [cancel])

  return [on, raise, lower]
}
