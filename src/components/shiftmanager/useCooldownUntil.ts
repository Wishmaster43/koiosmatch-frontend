/**
 * useCooldownUntil — true while an ISO moment lies in the future (SM-MANUAL-SYNC-GATE-1).
 * Re-evaluates every 30 s through an effect-owned interval and at once when the moment
 * changes; no interval ticks while there is no moment (TEARDOWN-TIMER-1).
 */
import { useEffect, useState } from 'react'

const TICK_MS = 30_000

// Whether the ISO string parses to a moment still ahead of now.
const isFuture = (iso: string | null | undefined): boolean => {
  if (!iso) return false
  const ms = new Date(iso).getTime()
  return !isNaN(ms) && ms > Date.now()
}

// Cooldown flag that flips back to false by itself once the moment has passed.
export function useCooldownUntil(iso: string | null | undefined): boolean {
  const [active, setActive] = useState(() => isFuture(iso))
  useEffect(() => {
    // Immediate re-evaluation for the new moment, then a slow tick only while one exists.
    setActive(isFuture(iso))
    if (!iso) return
    const id = setInterval(() => setActive(isFuture(iso)), TICK_MS)
    return () => clearInterval(id)
  }, [iso])
  return active
}
