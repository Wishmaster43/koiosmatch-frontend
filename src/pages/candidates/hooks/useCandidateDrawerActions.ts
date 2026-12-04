/**
 * useCandidateDrawerActions — drawer open/close state + the single-record
 * lifecycle mutations of the candidates page (§0.3 split from CandidatesPage):
 * select (light row → full record fetch), archive, restore,
 * mark-for-deletion (ERASE-1) and the hard-delete preview flow. The list
 * updates (remove row, total--) stay optimistic; the backend re-checks (§3B).
 * (The old ARCH-3 workaround — skipping the fetch for archived rows because the
 * detail endpoint 404'd on soft-deleted records — was removed once ARCH-READ-1
 * landed BE-side, 2026-07-13: every candidate read path is withTrashed now.)
 *
 * Archive/mark-deletion are GUARDED (§3B, ARCHIVE-GUARD): a candidate must
 * never move to Gearchiveerd/Prullenbak while a live application or active
 * match still hangs on it. A cheap row-level check decides whether the full
 * live-blockers fetch is worth it; if it finds any, the ArchiveGuardModal
 * opens instead of calling the API. The 409 catch is the safety net in case
 * that heuristic (or the backend guard, once shipped) disagrees.
 */
import { useState, useRef, useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import api from '@/lib/api'
import { withIdempotencyKey } from '@/lib/idempotency'
import { useConfirm } from '@/hooks/useConfirm'
import { useCandidateRecord } from './useCandidateMutations'
import { needsLiveCheck, fetchLiveBlockers, liveFromError } from '../data/archiveGuard'
import type { BlockingApplication, BlockingMatch } from '../data/archiveGuard'
import type { Candidate } from '@/types/candidate'
import type { Id } from '@/types/common'
import type { LookupItem } from '@/context/LookupsContext'

// The archive-guard modal's target: which candidate, which flow (archive vs
// trash) and the blockers to list + resolve.
export interface ArchiveGuardTarget {
  candidateId: Id
  candidateName: string
  mode: 'archive' | 'trash'
  applications: BlockingApplication[]
  matches: BlockingMatch[]
}

interface Args {
  candidates: Candidate[]
  setCandidates: (fn: (prev: Candidate[]) => Candidate[]) => void
  setTotal: (fn: (prev: number) => number) => void
  // Optional action renders as a link-button in the page banner (e.g. "Openen").
  notifyMsg: (msg: { type: string; text: string; action?: { label: string; onClick: () => void } }) => void
  t: (key: string, opts?: Record<string, unknown>) => string
  // GONE-BANNER-1: marks the drawer-URL hook's NEXT close as a replace instead
  // of a push, so a stale `?open=<dead-id>` never survives a "record gone" close
  // for back to re-trigger — optional so callers without a URL sync still work.
  markGoneClose?: () => void
  // The live tenant funnel lookup (LookupsContext), threaded from CandidatesPage
  // (which already reads useLookups()) so the archive guard judges terminal
  // stages against the TENANT lookup, never the DEFAULT_FUNNEL_TYPES seed
  // (HERAUDIT-2-REST-FE) — optional so a caller without the provider (tests)
  // still falls back to archiveGuard's own seed default.
  funnelTypes?: LookupItem[]
}

// Drawer selection + lifecycle actions for CandidatesPage: open/close, in-place patch, archive/restore/delete, all optimistic against the list.
export function useCandidateDrawerActions({ candidates, setCandidates, setTotal, notifyMsg, t, markGoneClose, funnelTypes }: Args) {
  const [selected,       setSelected]       = useState<Candidate | null>(null)
  const [detail,         setDetail]         = useState<Candidate | null>(null)
  const [drawerExpanded, setDrawerExpanded] = useState(false)
  // Deep-link target tab (contact-cell → communication, funnel-chip → work); row click = default.
  const [drawerTab,      setDrawerTab]      = useState<string | undefined>(undefined)
  const selectedIdRef = useRef<Id | null>(null)
  // House confirmation dialog (§0 restschuld) — replaces the native window.confirm() below.
  const { confirm, dialog } = useConfirm()

  // Full-record load + edit persistence (fetch/PATCH live in the hook, §3).
  const { fetchDetail, patchCandidate } = useCandidateRecord()
  const queryClient = useQueryClient()

  const closeDrawer = useCallback(() => { selectedIdRef.current = null; setSelected(null); setDetail(null); setDrawerExpanded(false) }, [])

  // Open a candidate: hand the light row to the drawer, then fetch the full record.
  // 404 ('gone') = a stale row (reseed / deleted elsewhere) → drop it + tell the user.
  // Stable identity (audit item 7 fast-follow): this feeds the table's memoized
  // rows via onSelect/onOpenTab — a per-render closure defeated the row memo.
  const selectCandidate = useCallback((c: Candidate, tab?: string) => {
    setDrawerTab(tab)
    selectedIdRef.current = c.id
    setSelected(c); setDetail(null); setDrawerExpanded(false)
    // ARCH-READ-1 (BE, 13/7): all candidate read paths are withTrashed now, so an
    // archived dossier fetches its full detail again (notes/timeline included).
    fetchDetail(c.id).then(full => {
      if (selectedIdRef.current !== c.id) return
      if (full === 'gone') {
        setCandidates(p => p.filter(x => x.id !== c.id))
        setTotal(v => Math.max(0, v - 1))
        // GONE-BANNER-1: replace, not push, the dead `?open=<id>` URL entry — a
        // push here would leave it one back-step away, re-triggering this exact
        // fetch/banner on browser back.
        markGoneClose?.()
        closeDrawer()
        notifyMsg({ type: 'error', text: t('drawer.recordGone') })
        return
      }
      if (full) setDetail(full)
    })
    // fetchDetail/setCandidates/setTotal/notifyMsg/t/markGoneClose are stable
    // (hook/setState/i18n/ref-wrapped).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Pure record refresh — NEVER routed through patchCandidate/PATCH. Refetches the
  // full detail and REPLACES the drawer's `detail` state directly, so match/
  // application/intake creates (WorkTab's `reload`) show fresh data everywhere —
  // MatchesTab, the header status/phase, Ervaring — without a hard refresh (Danny
  // P1: WorkTab used to only update its OWN local apps/appts state, leaving the
  // rest of the drawer, which reads the shared `c` record, stale until reopen).
  const refreshRecord = useCallback(async (id: Id) => {
    const full = await fetchDetail(id)
    if (selectedIdRef.current !== id) return // drawer moved on to another candidate meanwhile
    if (full && full !== 'gone') setDetail(full)
    // LIVE-DATA-1: the table chips and KPIs must follow a match/application/intake created in the drawer.
    queryClient.invalidateQueries({ queryKey: ['candidates'] })
    // fetchDetail is stable (hook, mirrors selectCandidate's own exhaustive-deps note above).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // LIVE-DATA-1: a row that left the current view (archived, restored, trashed) leaves the
  // list, the total and the KPI counts together, then the drawer closes.
  const dropRow = (id: Id) => {
    setCandidates(p => p.filter(x => x.id !== id))
    setTotal(v => Math.max(0, v - 1))
    queryClient.invalidateQueries({ queryKey: ['candidates', 'stats'] })
    closeDrawer()
  }

  // Shared shape of every lifecycle mutation: call → drop row → close → toast.
  // A 409 carrying the forward-compat `{ live }` guard payload opens the guard
  // modal instead of the generic failure toast (point 4 of the ARCHIVE-GUARD spec).
  const lifecycleCall = async (call: () => Promise<unknown>, id: Id, okKey: string, failKey: string, guardMode?: 'archive' | 'trash') => {
    const cand = candidates.find(x => x.id === id)
    try {
      await call()
      dropRow(id)
      // Named + clickable (Danny 13/7): the row leaves the current view, so the
      // action link is how you jump straight back to the dossier.
      notifyMsg({
        type: 'success',
        text: t(okKey, { name: cand?.name ?? '' }),
        action: { label: t('drawer.openRestored'), onClick: () => selectCandidate({ id, name: cand?.name ?? '', archived: true } as Candidate) },
      })
    } catch (e) {
      const live = guardMode ? liveFromError(e) : null
      if (live) {
        setArchiveGuard({ candidateId: id, candidateName: cand?.name ?? '', mode: guardMode as 'archive' | 'trash', ...live })
        return
      }
      notifyMsg({ type: 'error', text: t(failKey) })
    }
  }

  // The actual API calls — also re-used once the guard modal resolves every blocker.
  const runArchive = (id: Id) =>
    // Enkelstuks-sweep (BE 5970c03): one record = the per-id route, never bulk-with-one-id.
    lifecycleCall(() => api.delete(`/candidates/${id}`), id, 'drawer.archivedNamed', 'drawer.archiveFailed', 'archive')
  const runMarkDeletion = (id: Id) =>
    // IDEMP-KEY-BODYLESS-1: a per-click key so a sibling-tab/retry double click never marks twice.
    lifecycleCall(() => api.post(`/candidates/${id}/mark-deletion`, {}, withIdempotencyKey()), id, 'erase.markedForDeletionNamed', 'erase.markFailed', 'trash')

  // Archive-guard modal state (§3B) — set when a pre-check or a 409 finds live blockers.
  const [archiveGuard, setArchiveGuard] = useState<ArchiveGuardTarget | null>(null)

  // Guarded entry point shared by archive + mark-deletion. The blockers check
  // runs FIRST: when it finds a live application/match the guard modal opens
  // and NOTHING else happens (no plain confirm — the modal itself is the
  // confirmation). Only the clear case falls through to the house ConfirmDialog
  // ("proceed directly as today" — §3B ARCHIVE-GUARD spec point 2), replacing
  // the native window.confirm() this used to call (§0 restschuld cleanup).
  const guardedLifecycle = async (id: Id, mode: 'archive' | 'trash', confirmKey: string, proceed: () => void) => {
    const cand = candidates.find(x => x.id === id)
    if (needsLiveCheck(cand, funnelTypes)) {
      const blockers = await fetchLiveBlockers(id, funnelTypes)
      if (blockers.applications.length || blockers.matches.length) {
        setArchiveGuard({ candidateId: id, candidateName: cand?.name ?? '', mode, ...blockers })
        return
      }
    }
    confirm(t(confirmKey, { name: cand?.name ?? '' }), proceed, { danger: true })
  }

  // Archive ONE candidate (soft-delete → Gearchiveerd) via the bulk route with a single id.
  const archiveOne = (id: Id) => guardedLifecycle(id, 'archive', 'drawer.archiveConfirm', () => runArchive(id))
  // Restore an ARCHIVED candidate (undo the soft-delete) — no live-link risk, unguarded.
  // Success names the candidate + offers an "open" action (Danny 2026-07-13): the row
  // leaves the archived view, so the link is how you jump straight to the dossier.
  const restoreOne = async (id: Id) => {
    const cand = candidates.find(x => x.id === id)
    try {
      // Enkelstuks-sweep (BE 5970c03): per-id restore for a single record.
      // IDEMP-KEY-BODYLESS-1: a per-click key so a sibling-tab/retry double click never restores twice.
      await api.post(`/candidates/${id}/restore`, undefined, withIdempotencyKey())
      dropRow(id)
      notifyMsg({
        type: 'success',
        text: t('drawer.restoredNamed', { name: cand?.name ?? '' }),
        action: { label: t('drawer.openRestored'), onClick: () => selectCandidate({ id, name: cand?.name ?? '' } as Candidate) },
      })
    } catch {
      notifyMsg({ type: 'error', text: t('drawer.restoreFailed') })
    }
  }
  // Move an ARCHIVED candidate to the trash (ERASE-1 stage 2, reversible).
  const markDeletionOne = (id: Id) => guardedLifecycle(id, 'trash', 'erase.markConfirm', () => runMarkDeletion(id))

  // The modal's primary action: every blocker resolved → run the real archive/mark-deletion.
  const resolveArchiveGuard = () => {
    if (!archiveGuard) return
    const { candidateId, mode } = archiveGuard
    setArchiveGuard(null)
    if (mode === 'archive') runArchive(candidateId)
    else runMarkDeletion(candidateId)
  }

  // PERMANENT delete — opens the deletion-preview popup first; onConfirm force-deletes.
  const [eraseTarget, setEraseTarget] = useState<{ id: Id; name: string } | null>(null)
  // Stage a candidate for permanent deletion; opens the deletion-preview popup before anything irreversible happens.
  const hardDeleteOne = (id: Id) => {
    const cand = candidates.find(x => x.id === id)
    setEraseTarget({ id, name: cand?.name ?? '' })
  }
  // Confirmed from the preview popup: force-delete for real via the /force route.
  const confirmHardDelete = async () => {
    if (!eraseTarget) return
    const id = eraseTarget.id
    setEraseTarget(null)
    await lifecycleCall(() => api.delete(`/candidates/${id}/force`), id, 'drawer.hardDeleted', 'drawer.hardDeleteFailed')
  }

  return {
    selected, setSelected, detail, setDetail, drawerExpanded, setDrawerExpanded, drawerTab,
    selectCandidate, closeDrawer, patchCandidate, refreshRecord,
    archiveOne, restoreOne, markDeletionOne,
    archiveGuard, setArchiveGuard, resolveArchiveGuard,
    eraseTarget, setEraseTarget, hardDeleteOne, confirmHardDelete,
    dialog,
  }
}
