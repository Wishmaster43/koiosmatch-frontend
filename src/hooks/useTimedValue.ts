/**
 * useTimedValue: a value that is shown for `ms` and then falls back to null, with the pending timer
 * cleared on unmount (TEARDOWN-TIMER-1). The generic twin of useTimedFlag for a copied id, a transient
 * message, anything the UI shows for a moment and then drops again.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

// [value, show, clear]: show sets the value and (re)arms the fall-back; clear drops it at once.
export type TimedValue<T> = [T | null, (value: T) => void, () => void]

export function useTimedValue<T>(ms: number): TimedValue<T> {
  const [value, setValue] = useState<T | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Drop a pending fall-back so it can never fire after the component is gone.
  const cancel = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  // Show the value and (re)arm the fall-back; a second show within `ms` replaces it and extends the window.
  const show = useCallback((next: T) => {
    cancel()
    setValue(next)
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      setValue(null)
    }, ms)
  }, [cancel, ms])

  // Clear immediately (a dismiss, an edit right after a save).
  const clear = useCallback(() => {
    cancel()
    setValue(null)
  }, [cancel])

  // Unmount clears the pending timer: no state update on an unmounted tree.
  useEffect(() => cancel, [cancel])

  return [value, show, clear]
}
