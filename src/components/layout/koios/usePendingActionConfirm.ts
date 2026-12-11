/**
 * usePendingActionConfirm: the confirm / refusal / cancel state machine of the
 * Koios pending-action card (moved out of KoiosPendingActionCard, behaviour unchanged).
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { confirmPendingAction, cancelPendingAction } from './koiosApi'
import { createdRefFromToolResult } from './koiosToolResult'
import { PrepareFailure, type useProposalCvConfirm } from './useProposalCvConfirm'
import { translateRefusalReason, refusalDetailText } from './refusalReasonText'
import type { KoiosContextRef } from '@/types/koios'
import type { KoiosPendingAction } from './koiosTypes'
import type { ActionBudget } from '@/types/actionBudget'
import type { Id } from '@/types/common'

export type CardStatus = 'proposed' | 'confirming' | 'submitting' | 'confirmed' | 'cancelled' | 'expired' | 'error' | 'refused' | 'partial'

// A pending-action REST call's error status, when the server rejects it because
// the proposal is gone/already resolved (never a generic error in that case).
const isExpiredStatus = (status?: number) => status === 404 || status === 410 || status === 422

// Remaining seconds until `expiresAt` (never negative).
function secondsLeft(expiresAt: string): number {
  return Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000))
}

// Owns the card status, the refusal facts and the confirm/cancel handlers.
export function usePendingActionConfirm(
  action: KoiosPendingAction,
  cv: ReturnType<typeof useProposalCvConfirm>,
  connectionInactive: boolean,
) {
  const { t } = useTranslation(['common', 'koios'])
  const [status, setStatus] = useState<CardStatus>('proposed')
  const [remaining, setRemaining] = useState(() => secondsLeft(action.expires_at))
  const [refusedReason, setRefusedReason] = useState<string | null>(null)
  // KOIOS-DECLINE-ENVELOPE-LOCALE-1: the server sentence under the translated title, only for the field-carrying slugs.
  const [refusedDetail, setRefusedDetail] = useState<string | null>(null)
  // KOIOS-CONFIRM-DECLINE-1 (PRIJSMODEL-C): the staffel stand on a budget-full decline.
  const [budget, setBudget] = useState<ActionBudget | null>(null)
  // KOIOS-DEDUPE-1: a duplicate-twin decline's existing record, present only
  // when the confirming user holds that record's view permission.
  const [existingRef, setExistingRef] = useState<{ type: string; id: Id; archived?: boolean } | null>(null)
  // The record the tool created (§0B; Danny 09-09: "I'm missing the hyperlinks on created tasks").
  const [created, setCreated] = useState<KoiosContextRef | null>(null)
  // CALLLIST-KEY-1: English warning strings from a reuse that could not apply a
  // requested channel/owner (the existing list kept its own stored values).
  const [warnings, setWarnings] = useState<string[] | null>(null)

  // Tick the expiry countdown every second; auto-expire once it hits zero.
  useEffect(() => {
    if (status !== 'proposed' && status !== 'confirming') return
    const id = setInterval(() => {
      const left = secondsLeft(action.expires_at)
      setRemaining(left)
      if (left <= 0) setStatus('expired')
    }, 1000)
    return () => clearInterval(id)
  }, [status, action.expires_at])

  // KOIOS-DECLINE-ENVELOPE-LOCALE-1: the shared slug translator (one table for this card and AssistDeclinedFace);
  // this card keeps its fallback order: the server text, then the slug itself.
  const translateReason = (reasonSlug?: string, errorText?: string) => translateRefusalReason(t, reasonSlug, errorText ?? reasonSlug)

  // Confirms the action; a destructive one requires an extra click (the "confirming"
  // step above) before it actually submits to the server.
  const confirm = () => {
    if (connectionInactive) return
    if (action.destructive && status !== 'confirming') { setStatus('confirming'); return }
    setStatus('submitting')
    // A propose_application action with a known application first makes sure a clean proposal CV exists.
    cv.prepareBody()
      .then((body) => (body ? confirmPendingAction(action.id, body) : confirmPendingAction(action.id)))
      .then((res: unknown) => {
        // ToolExecutor::executePending still answers HTTP 200 "executed" when the
        // tool itself refuses (consent fail-closed, not-found, …) — the refusal
        // rides in `data.error` / `data.reason` (VoorstelSollicitatie/StartInterview
        // shape), never a 4xx. Surface it honestly instead of a false "confirmed".
        // REFUSAL-CONVENTION-1 (gap-map, definitive): `ok` is the ONLY
        // discriminator; `remembered[]` marks a PARTIAL execution
        // (deliberately skipped sub-actions); `reason` is the translated
        // carrier, the slug is always present on refusal AND on every
        // withholding; `error` is only the human fallback (and the path
        // for the ~67 not-yet-normalised tools). Every key is English-only since
        // KOIOS-TOOL-RESULT-KEYS-1 (entity keys) and -2 (outcome keys).
        const data = (res as { data?: Record<string, unknown> })?.data
        const ok = typeof data?.ok === 'boolean' ? data.ok : undefined
        const reason = typeof data?.reason === 'string' ? data.reason : undefined
        const error = typeof data?.error === 'string' ? data.error : undefined
        const remembered = Array.isArray(data?.remembered) ? (data.remembered as string[]) : undefined
        const hasOkKey = data != null && 'ok' in data
        if (ok === false || (!hasOkKey && (reason || error))) {
          setRefusedReason(translateReason(reason, error))
          setRefusedDetail(refusalDetailText(reason, error))
          setStatus('refused')
          return
        }
        if (remembered?.length || reason) {
          setRefusedReason(translateReason(reason, error))
          setRefusedDetail(refusalDetailText(reason, error))
          setStatus('partial')
          return
        }
        setCreated(createdRefFromToolResult(data, action.title))
        // CALLLIST-KEY-1: `warnings` (English strings) only present when a reuse
        // could not apply a requested channel/owner — never shown otherwise.
        const toolWarnings = (data as Record<string, unknown> | null)?.warnings
        setWarnings(Array.isArray(toolWarnings) && toolWarnings.length ? (toolWarnings as string[]) : null)
        setStatus('confirmed')
      })
      .catch((e) => {
        // Preparation failed: the refused face with the prepare message; nothing was POSTed.
        if (e instanceof PrepareFailure) { setRefusedReason(e.message); setStatus('refused'); return }
        // KOIOS-CONFIRM-DECLINE-1 (PRIJSMODEL-C): a genuine tool refusal is now a
        // 422 { status: 'declined', message, data: { budget? } } — checked BEFORE
        // the generic expired/already-resolved fallback, or a budget-full decline
        // would misread as "this proposal has expired".
        // KOIOS-DEDUPE-1: a duplicate-twin decline also carries `code` (e.g.
        // `duplicate_candidate[_archived]`) and `ref` (the existing record,
        // present only for a caller holding its view permission).
        // PROPOSAL-CV-PANEL-1: the server rejected the chosen CV; the card stays pending and allows a retry.
        if (cv.handleOverrideError(e)) { setStatus('proposed'); return }
        const body = e?.response?.data as {
          status?: string; message?: string
          // `reason` is English-only (KOIOS-TOOL-RESULT-KEYS-1); the type names the members this branch reads.
          data?: Record<string, unknown> & { budget?: ActionBudget; code?: string; ref?: { type: string; id: Id; archived?: boolean } }
        } | undefined
        if (body?.status === 'declined') {
          // §5: a decline's `message` is the BE's English fallback prose — translate via the slug instead of showing it.
          // Measured in the BE (BuildsToolResult.php): declinedDuplicate() stamps the slug as `code`, refused() carries it
          // only as `reason` (REFUSAL-CONVENTION-1), so read code first and the reason after it.
          const code = body.data?.code ?? (typeof body.data?.reason === 'string' ? body.data.reason : undefined)
          if (code?.startsWith('duplicate_')) {
            setRefusedReason(t(code.endsWith('_archived')
              ? 'notesAssist.execute.declined.duplicate_archived'
              : 'notesAssist.execute.declined.duplicate'))
          } else if (code === 'proposal_cv_required') {
            // Y-002: a browserless proposal needs a stored CV of the application.
            setRefusedReason(t('notesAssist.execute.declined.proposal_cv_required'))
          } else if (code === 'contact_required') {
            // PROPOSE-CONTACT-DEFAULT-1: no contact on the item and the vacancy has none to default to.
            setRefusedReason(t('notesAssist.execute.declined.contact_required'))
          } else {
            // Any other decline: translate the stable reason slug, fall back to the server message.
            setRefusedReason(translateReason(code, body.message))
            setRefusedDetail(refusalDetailText(code, body.message))
          }
          setBudget(body.data?.budget ?? null)
          setExistingRef(body.data?.ref ?? null)
          setStatus('refused')
          return
        }
        setStatus(isExpiredStatus(e?.response?.status) ? 'expired' : 'error')
      })
  }

  // The secondary button either steps BACK out of the destructive 2nd-step
  // confirm (no API call — nothing was submitted yet) or actually cancels the
  // proposal server-side.
  const cancel = () => {
    if (status === 'confirming') { setStatus('proposed'); return }
    setStatus('submitting')
    cancelPendingAction(action.id)
      .then(() => setStatus('cancelled'))
      .catch((e) => setStatus(isExpiredStatus(e?.response?.status) ? 'expired' : 'error'))
  }

  return { status, remaining, refusedReason, refusedDetail, budget, existingRef, created, warnings, confirm, cancel }
}
