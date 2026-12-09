/**
 * useBackofficeCoupleBulk — the shared "queue selection for backoffice coupling"
 * bulk action (SYNC-BULK-1, §3B — bulk is the 3rd of the three coupling paths:
 * manual/bulk/workflow). By default shares the ONE generic POST /sync/{entity}/bulk
 * endpoint the per-record BackofficeLinksTab already uses; a caller may override the
 * route and body per target through `buildRequest` (matches/HelloFlex posts
 * /matches/bulk/couple) and mark module-gated targets through `moduleGatedTargets`
 * (403 reads as module-off, 409 helloflex_contracts_disabled as contracts-off).
 * Both routes return
 * { queued, skipped } — NOT the `updated` shape bulkMutate reconciles on — so this
 * stays a small dedicated adapter: nothing on the row changes visibly on QUEUE (no
 * optimistic patch), and the toast stays honest — "queued", never "done" — plus the
 * skipped count so a matrix block or an unknown/other-tenant id is never silently
 * swallowed.
 *
 * Hand-copied three times (candidates/customers/matches) before this consolidation.
 * Matches had grown two behaviours the other two never had — a per-reason skip
 * breakdown (HF-CONTRACTMAP-1) and an 'info' (not 'warning') tone on a partial
 * queue — both kept here as opt-in params so every consumer's behaviour stays
 * byte-for-byte what it was before.
 */
import { useEffect, useRef } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { TFunction } from 'i18next'
import api, { isServiceUnavailable } from '@/lib/api'
import { queryClient } from '@/lib/queryClient'
import { pollWithBackoff } from '@/lib/pollWithBackoff'
import type { BackofficeLink } from '@/lib/backofficeLink'
import { reasonBreakdown as computeReasonBreakdown } from '@/lib/bulkSkipReasons'
import type { Id } from '@/types/common'

type CoupleTarget = 'helloflex' | 'shiftmanager'

// LIVE-DATA-1 rule 4 / GEO-POLL-1: poll steps after a queued couple; 240 s honest cap because the HelloFlex queue is rate-limited.
export const COUPLE_POLL_DELAYS_MS = [5000, 10000, 15000, 30000, 60000, 60000, 60000] as const

// The minimal row shape the poll reads out of any entity's cached list.
export interface CoupleRow { id?: Id; helloflexLink?: BackofficeLink | null; shiftmanagerLink?: BackofficeLink | null }

interface UseBackofficeCoupleBulkArgs {
  // The /sync/{entity}/bulk path segment ('candidates' | 'customers' | 'matches').
  entity: string
  selectedIds: Set<Id>
  setSelectedIds: Dispatch<SetStateAction<Set<Id>>>
  notify: (type: string, msg: string) => void
  t: TFunction
  // Resolves a target system to its display name; each entity keeps its own i18n key.
  targetLabel: (target: CoupleTarget) => string
  // HF-CONTRACTMAP-1 (matches only): groups a reasoned `skipped` array into a
  // human breakdown string, driving the *Reasoned toast variant when non-empty.
  reasonBreakdown?: (skipped: unknown[]) => string
  // Tone of the partial-queue toast — matches uses 'info', candidates/customers 'warning'.
  partialTone?: 'warning' | 'info'
  // HF-BULK-COUPLE-1 (matches only): per-target route + body override; absent = the generic /sync/{entity}/bulk shape.
  buildRequest?: (system: CoupleTarget, ids: Id[]) => { url: string; body: unknown } | null
  // Targets whose route is module-gated: a 403 there reads as the module-off toast, not a generic error.
  moduleGatedTargets?: CoupleTarget[]
  // Query-key prefix of the entity's list(s); invalidated so rows follow the server's coupling state.
  listKeyPrefix: readonly unknown[]
  // Extracts the rows out of ONE cached list entry (the cached shape differs per entity).
  rowsOf: (cached: unknown) => ReadonlyArray<CoupleRow>
}

// Builds the bulkCoupleBackoffice(system) action shared by candidates/customers/matches (see file doc above).
export function useBackofficeCoupleBulk({ entity, selectedIds, setSelectedIds, notify, t, targetLabel, reasonBreakdown, partialTone = 'warning', buildRequest, moduleGatedTargets = [], listKeyPrefix, rowsOf }: UseBackofficeCoupleBulkArgs) {
  // Alive flag re-armed in the effect setup (StrictMode-safe, REFS-IN-EFFECTS-1); stops the poll on unmount.
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  // One poll step: refetch the lists, then report landed when no queued visible row is still pending for the target.
  const pollStep = (system: CoupleTarget, queuedIds: ReadonlyArray<unknown>) => async (): Promise<boolean> => {
    await queryClient.invalidateQueries({ queryKey: listKeyPrefix })
    const wanted = new Set(queuedIds.map(String))
    return !queryClient.getQueriesData({ queryKey: listKeyPrefix }).some(([, data]) =>
      rowsOf(data).some(row => {
        if (row.id == null || !wanted.has(String(row.id))) return false
        return (system === 'helloflex' ? row.helloflexLink : row.shiftmanagerLink)?.status === 'pending'
      }))
  }

  return (system: CoupleTarget) => {
    const ids = [...selectedIds]
    if (!ids.length) return
    setSelectedIds(new Set())
    const label = targetLabel(system)
    const custom = buildRequest?.(system, ids) ?? null
    api.post(custom?.url ?? `/sync/${entity}/bulk`, custom ? custom.body : { ids, system })
      .then((res) => {
        const queuedList: unknown[] = Array.isArray(res.data?.queued) ? res.data.queued : []
        const queued = queuedList.length
        const skippedArr = Array.isArray(res.data?.skipped) ? res.data.skipped : []
        const skipped = skippedArr.length
        // HF-ENTITY-SYNC-1a: the additive `skip_reasons` map ({id: code}: unknown_id, blocked,
        // hf_ensurer_owned) turns a bare skipped id into a reasoned row; an id the map does not
        // name stays bare, so the pre-1a shape renders exactly as before.
        const skipMap: Record<string, unknown> = res.data?.skip_reasons && typeof res.data.skip_reasons === 'object' ? res.data.skip_reasons : {}
        const skippedRows: unknown[] = skippedArr.map((id: unknown) => (typeof id === 'string' && typeof skipMap[id] === 'string' ? { id, reason_code: skipMap[id] } : id))
        // The caller's own breakdown wins (matches); every other caller reads the reasoned rows through the shared helper.
        const breakdownOf = (rows: unknown[]): string => (reasonBreakdown ? reasonBreakdown(rows) : computeReasonBreakdown(rows, t))
        // CLAIM-1: a third list `already_queued` next to `queued`/`skipped` — rows
        // whose sync claim was already live; these are NEVER counted as failures.
        const alreadyArr = Array.isArray(res.data?.already_queued) ? res.data.already_queued : []
        const already = alreadyArr.length
        const total = queued + skipped + already
        if (already > 0) {
          // A mixed already_queued + skipped batch still owes the per-reason
          // breakdown (HF-CONTRACTMAP-1) — before CLAIM-1 those already-live
          // rows sat in `queued` and the breakdown showed; keep showing it.
          const breakdown = skipped > 0 ? breakdownOf(skippedRows) : ''
          if (breakdown) notify(partialTone, t('bulk.coupleQueuedPartialAlreadyQueuedReasoned', { target: label, queued, total, already, skipped, breakdown }))
          else notify(partialTone, t('bulk.coupleQueuedPartialAlreadyQueued', { target: label, queued, total, already, skipped }))
        } else if (skipped > 0) {
          const breakdown = breakdownOf(skippedRows)
          if (breakdown) notify(partialTone, t('bulk.coupleQueuedPartialReasoned', { target: label, queued, total, skipped, breakdown }))
          else notify(partialTone, t('bulk.coupleQueuedPartial', { target: label, queued, total, skipped }))
        } else notify('success', t('bulk.coupleQueued', { target: label, count: queued }))
        // Follow the server: show pending now, then poll until the queued rows leave 'pending' (un-awaited, stops on unmount).
        if (queued > 0) {
          void queryClient.invalidateQueries({ queryKey: listKeyPrefix })
          void pollWithBackoff(COUPLE_POLL_DELAYS_MS, pollStep(system, queuedList.length ? queuedList : ids), () => alive.current)
        }
      })
      .catch((err) => {
        // 404 (route not yet deployed) and 503 (module not configured for this
        // tenant) both read as "not available right now", never a hard error.
        const gated = moduleGatedTargets.includes(system)
        if (gated && err?.response?.status === 403) notify('error', t('bulk.coupleModuleOff'))
        else if (gated && err?.response?.status === 409 && err?.response?.data?.code === 'helloflex_contracts_disabled') notify('error', t('bulk.coupleContractsDisabled'))
        else if (err?.response?.status === 404 || isServiceUnavailable(err)) notify('info', t('bulk.coupleUnavailable'))
        else notify('error', t('bulk.mutateError'))
      })
  }
}
