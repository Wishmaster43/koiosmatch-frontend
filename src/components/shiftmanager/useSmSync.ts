/**
 * useSmSync — fires POST /sm_reports/sync (SYNC-1) for one chosen connection and
 * tracks the queued/throttled/error feedback. The response is 202 {queued[],
 * last_synced_at} — work is QUEUED, not done. GEO-POLL-1: a queued job "can take a
 * few minutes", so this re-checks the dashboard sync-sources query on a backoff
 * schedule until its cached snapshot actually changes (the job landed) or an
 * honest cap runs out — never a single fixed-delay refetch sized to yesterday's
 * latency, and never an unbounded interval poll either.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import api from '@/lib/api'
import { invalidateSmData } from './invalidateSmData'

// Backoff schedule for re-checking sync-sources after a queued sync: 145 s of steps plus a slow 3 x 60 s tail = 325 s total.
const SYNC_POLL_DELAYS_MS = [5000, 5000, 10000, 15000, 20000, 30000, 30000, 30000, 60000, 60000, 60000]

export type SmSyncScope = 'all' | 'candidates' | 'customers' | 'shifts'
export type SmSyncResult =
  | { kind: 'queued' }
  | { kind: 'throttled'; retryAfter: number }
  | { kind: 'cooldown'; nextAllowedAt: string }
  | { kind: 'error'; reason: 'unknownConnection' | 'failed' }

// Fires the queued sync + tracks queued/throttled/error feedback, then backoff-polls
// sync-sources until it changes or the cap runs out (see module doc above).
export function useSmSync() {
  const queryClient = useQueryClient()
  const [syncing, setSyncing] = useState(false)
  const [result, setResult]   = useState<SmSyncResult | null>(null)
  // N007-POINT3-FIX-1: true from the 202 response until the backoff poll sees the
  // landed snapshot, hits its cap, or errors — keeps the button in a visible "done
  // state" window so a second click right after success does not re-queue the sync.
  const [awaitingSnapshot, setAwaitingSnapshot] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Bumped on every new sync/unmount so an in-flight poll from a stale sync never
  // keeps ticking after a fresher one started.
  const generationRef = useRef(0)

  // Stops any in-flight backoff poll.
  const stopPoll = useCallback(() => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
    generationRef.current += 1
  }, [])

  useEffect(() => stopPoll, [stopPoll])

  // Backoff poll: re-check sync-sources until its cached snapshot changes (the
  // queued job landed) or the honest delay schedule runs out. Held in a ref (not
  // useCallback) so the self-recursive call carries no TDZ warning and `sync`
  // below never needs it in its own dependency array. REFS-IN-EFFECTS-1: written
  // in a dependency-less effect, never during render.
  const pollUntilLandedRef = useRef<(generation: number, before: string, step: number) => void>(() => {})
  useEffect(() => {
    pollUntilLandedRef.current = (generation, before, step) => {
      if (step >= SYNC_POLL_DELAYS_MS.length) {
        // Cap reached without seeing a change — stop blocking the button, the job
        // may still land later and the dashboard will pick it up on its own.
        if (generationRef.current === generation) setAwaitingSnapshot(false)
        return
      }
      timerRef.current = setTimeout(async () => {
        if (generationRef.current !== generation) return
        await queryClient.invalidateQueries({ queryKey: ['dashboard', 'sync-sources'] })
        if (generationRef.current !== generation) return
        const after = JSON.stringify(queryClient.getQueryData(['dashboard', 'sync-sources']) ?? null)
        if (after !== before) { setAwaitingSnapshot(false); await invalidateSmData(queryClient); return } // landed: refresh every Shiftmanager-fed reader
        pollUntilLandedRef.current(generation, before, step + 1)
      }, SYNC_POLL_DELAYS_MS[step])
    }
  })

  // Trigger the queued sync for one connection; scope defaults to the backend's own
  // 'all' default when omitted.
  const sync = useCallback(async (connectionId: string, scope?: SmSyncScope) => {
    stopPoll()
    setSyncing(true)
    setAwaitingSnapshot(false)
    setResult(null)
    try {
      const before = JSON.stringify(queryClient.getQueryData(['dashboard', 'sync-sources']) ?? null)
      await api.post('/sm_reports/sync', { connection_id: connectionId, scope })
      setResult({ kind: 'queued' })
      // Success: hold the done state until the poll sees the landed snapshot, caps
      // out, or the next sync call resets it — a repeat click while this is true
      // never re-queues the job.
      setAwaitingSnapshot(true)
      await invalidateSmData(queryClient)
      pollUntilLandedRef.current(generationRef.current, before, 0)
    } catch (err) {
      const e = err as { response?: { status?: number; data?: { retry_after?: number; code?: string; next_allowed_at?: string } } }
      const status = e.response?.status
      const nextAllowedAt = e.response?.data?.next_allowed_at
      if (status === 429 && e.response?.data?.code === 'sm_sync_cooldown' && typeof nextAllowedAt === 'string') {
        // Tenant cooldown hit: show the moment and refresh sync-sources so the button reads next_allowed_at and disables itself.
        setResult({ kind: 'cooldown', nextAllowedAt })
        await queryClient.invalidateQueries({ queryKey: ['dashboard', 'sync-sources'] })
      } else if (status === 429) {
        setResult({ kind: 'throttled', retryAfter: e.response?.data?.retry_after ?? 60 })
      } else {
        // Never render server prose: the code sm_connection_unavailable (or, without a code, a bare 422) maps to a translated reason.
        const code = e.response?.data?.code
        setResult({ kind: 'error', reason: code === 'sm_connection_unavailable' || (!code && status === 422) ? 'unknownConnection' : 'failed' })
      }
    } finally {
      setSyncing(false)
    }
  }, [queryClient, stopPoll])

  return { syncing, awaitingSnapshot, result, sync }
}
