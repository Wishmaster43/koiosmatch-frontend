/**
 * KoiosPendingActionCard — the confirmation card for a proposed Koios write
 * (KOIOS-AGENT-PLAN §6, dormant until the backend attaches `pending_action` to
 * a chat reply — feature-detected by the caller, KoiosPanel). Entity chip
 * (+ owner when the preview carries one) · preview rows (old → new / payload
 * lines) · the shared ActionRuleBanner for the matrix warning · Bevestigen/
 * Annuleren, with a second confirm step for destructive actions · a subtle
 * expiry countdown that auto-expires the card. Confirm/cancel POST to the
 * pending-action endpoints (koiosApi); an expired/already-resolved action
 * (404/410/422) renders an honest "this proposal has expired" state instead of
 * a generic error.
 *
 * KOIOS-AGENT-FE-1 P1-afronding: (1) an integration tool (connection_active ===
 * false, from GET /ai/koios/capabilities via the shared useKoiosToolCapabilities
 * cache) shows an honest "connection needed" notice and disables Confirm — never
 * a silent failure after click; (2) the tool's own consent-fail-closed refusal
 * (ToolExecutor::executePending still returns HTTP 200 "executed" — the tool
 * itself hands back `{ error }` / `{ ok: false, reason }`, measured against
 * VoorstelSollicitatie.php/StartInterview.php) renders as an honest refusal
 * instead of the generic "confirmed" state.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, AlertTriangle } from 'lucide-react'
import { ActionRuleBanner } from '@/components/actionrules'
import Button from '@/components/ui/Button'
import CalloutBox from '@/components/ui/CalloutBox'
import { Caption, GroupLabel } from '@/components/ui/typography'
import SoftChip from '@/components/ui/SoftChip'
import { useNumberFormat } from '@/lib/formatters'
import { confirmPendingAction, cancelPendingAction } from './koiosApi'
import { createdRefFromToolResult } from './koiosToolResult'
import { useProposalCvConfirm, PrepareFailure } from './useProposalCvConfirm'
import { KoiosRefChip } from './KoiosResultCards'
import { pageForResultRef } from './koiosResultLinks'
import { translateRefusalReason, refusalDetailText } from './refusalReasonText'
import type { KoiosContextRef } from '@/types/koios'
import { entityIconEl } from './koiosEntityIcons'
import { useKoiosToolCapabilities, findToolCapability, KOIOS_CONNECTION_HASH } from './useKoiosToolCapabilities'
import { shapePreviewRows, type ShapedPreviewRow } from './pendingPreview'
import type { KoiosPendingAction, KoiosPreviewRow, KoiosResultRef } from './koiosTypes'
import type { ActionBudget } from '@/types/actionBudget'
import type { Id } from '@/types/common'

type CardStatus = 'proposed' | 'confirming' | 'submitting' | 'confirmed' | 'cancelled' | 'expired' | 'error' | 'refused' | 'partial'

// A pending-action REST call's error status, when the server rejects it because
// the proposal is gone/already resolved (never a generic error in that case).
const isExpiredStatus = (status?: number) => status === 404 || status === 410 || status === 422

// Best-effort: surface an "owner" preview row next to the entity chip, if present
// (KOIOS-AGENT-PLAN §7 Job 2 — "naam + eigenaar wanneer aanwezig in preview").
function findOwner(preview: KoiosPreviewRow[]): string | null {
  const row = preview.find((r) => /eigenaar|owner/i.test(r.label))
  return row ? (row.after ?? row.text ?? row.before ?? null) : null
}

// Remaining seconds until `expiresAt` (never negative).
function secondsLeft(expiresAt: string): number {
  return Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000))
}

// One preview row: "label · before → after" or "label: text".
function PreviewRow({ row }: { row: ShapedPreviewRow }) {
  return (
    <div style={{ display: 'flex', gap: 6, fontSize: 12, padding: '3px 0' }}>
      <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>{row.label}</span>
      {row.before != null || row.after != null ? (
        <span style={{ color: 'var(--text)' }}>{row.before ?? '—'} → {row.after ?? '—'}</span>
      ) : (
        <span style={{ color: 'var(--text)' }}>{row.text}</span>
      )}
    </div>
  )
}

// One assist-panel card for a Koios-proposed action: countdown, confirm/cancel,
// and (for a destructive action) a required second confirm step before submitting.
export default function KoiosPendingActionCard({ action }: { action: KoiosPendingAction }) {
  const { t, i18n } = useTranslation(['common', 'koios'])
  const { formatNumber } = useNumberFormat()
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
  // PROPOSAL-CV-PANEL-1: the CV preparation phase and a rejected override (the card stays pending).
  const cv = useProposalCvConfirm(action)

  // The tool's connection gate (KOIOS-AGENT-FE-1 rule 1): an integration tool with
  // an inactive connection is never offered as a silent-failing confirm.
  const { tools: capabilityTools, isLoading: capsLoading, isError: capsError } = useKoiosToolCapabilities()
  const toolCapability = findToolCapability(capabilityTools, action.tool)
  const connectionInactive = toolCapability?.connection_active === false
  // Gate interim states (never silently open OR silently bricked): loading holds
  // the confirm with a visible reason; a failed check keeps confirm usable — the
  // server's own RequiresActiveConnection gate re-checks — but says so honestly.
  const gateChecking = capsLoading && !!action.tool
  const connectionHash = toolCapability?.connection ? KOIOS_CONNECTION_HASH[toolCapability.connection] : undefined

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

  const owner = findOwner(action.preview) ?? action.entity_ref.owner
  // Row shaping: translated labels, humanised dates, id/UUID rows hidden, the
  // model's confidence pulled out into its own caption (KOIOS-PENDING-CARD-FACE-1).
  const { rows: previewRows, confidence } = shapePreviewRows(action.preview, t, i18n)
  // No duplicate header: when the entity chip would repeat the title verbatim,
  // render the title once and fold the owner suffix into that single line.
  const chipDuplicatesTitle = action.entity_ref.label.trim() === action.title.trim()
  // Countdown text switches from a developer-facing seconds tick (still ticking
  // every second underneath, to drive the auto-expire) to a minutes display —
  // "Expires within a minute" below 60s, otherwise a rounded-up minute count.
  const countdownText = remaining < 60
    ? t('koios.pendingAction.expiresSoon')
    : t('koios.pendingAction.expiresIn', { count: Math.ceil(remaining / 60) })

  return (
    <div data-testid="koios-pending-action" data-status={status}
      style={{ marginTop: 8, padding: 12, borderRadius: 10, background: 'var(--surface)',
        border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 8 }}>

      {/* Title, with the owner suffix folded in when the chip below would only
          repeat this same text (KOIOS-PENDING-CARD-FACE-1: no duplicate header). */}
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)' }}>
        {action.title}
        {chipDuplicatesTitle && owner && (
          <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}> · {t('koios.pendingAction.owner', { name: owner })}</span>
        )}
      </div>

      {/* Entity chip + owner — skipped when it would only repeat the title above. */}
      {!chipDuplicatesTitle && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
          <span style={{ width: 22, height: 22, borderRadius: '50%', flexShrink: 0, display: 'flex',
            alignItems: 'center', justifyContent: 'center', background: 'var(--color-primary-bg)', color: 'var(--color-primary-text)' }}>
            {entityIconEl(action.entity_ref.type, { size: 12 })}
          </span>
          <span style={{ fontWeight: 500, color: 'var(--text)' }}>{action.entity_ref.label}</span>
          {owner && <span style={{ color: 'var(--text-muted)' }}>· {t('koios.pendingAction.owner', { name: owner })}</span>}
        </div>
      )}

      {/* Preview / diff rows — id/UUID rows hidden, dates humanised, labels translated */}
      {previewRows.length > 0 && (
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 6 }}>
          {previewRows.map((row, i) => <PreviewRow key={i} row={row} />)}
        </div>
      )}

      {action.warning && (
        <ActionRuleBanner decision={{ effect: 'warn', popup_code: action.warning.popup_code, message: action.warning.message }} />
      )}

      {/* Integration connection gate — the tool exists but its connection is inactive. */}
      {connectionInactive && (
        connectionHash
          ? <a href={connectionHash} className="no-underline" aria-label={t('capabilities.connectionNeeded', { ns: 'koios' })}>
              <SoftChip label={t('capabilities.connectionNeeded', { ns: 'koios' })} color="var(--color-warning)" />
            </a>
          : <SoftChip label={t('capabilities.connectionNeeded', { ns: 'koios' })} color="var(--color-warning)"
              title={t('capabilities.connectionSectionMissing', { ns: 'koios' })} />
      )}

      {status === 'partial' && (
        <CalloutBox variant="warning" title={t('koios.pendingAction.partialTitle')}>
          {refusedReason}
          {refusedDetail && refusedDetail !== refusedReason && <Caption as="p" style={{ marginTop: 4 }}>{refusedDetail}</Caption>}
        </CalloutBox>
      )}
      {status === 'refused' && (
        <CalloutBox variant="warning" title={t('koios.pendingAction.refusedTitle')}>
          {refusedReason}
          {/* The detail line is skipped when the title already IS the server sentence (unknown slug fallback). */}
          {refusedDetail && refusedDetail !== refusedReason && <Caption as="p" style={{ marginTop: 4 }}>{refusedDetail}</Caption>}
          {/* KOIOS-CONFIRM-DECLINE-1: the staffel stand on a budget-full decline. */}
          {budget && (
            <Caption as="p" style={{ marginTop: 4 }}>
              {budget.used != null && budget.allowance != null && t('koios.pendingAction.budgetLine', {
                used: formatNumber(budget.used), allowance: formatNumber(budget.allowance), unit: budget.unit ?? '',
              })}
              {budget.upgrade_hint?.next_tier_label && (
                <> · {t('koios.pendingAction.upgradeHint', { tier: budget.upgrade_hint.next_tier_label })}</>
              )}
            </Caption>
          )}
          {/* KOIOS-DEDUPE-1: a duplicate-twin decline links to the existing record —
              rendered only when the server sent a ref (no rights = no ref = no chip). */}
          {existingRef && pageForResultRef(existingRef.type) && (
            <div style={{ marginTop: 4 }}>
              <KoiosRefChip
                item={{
                  type: existingRef.type, id: existingRef.id,
                  label: t('koios.pendingAction.openExisting'),
                  subtitle: existingRef.archived ? t('koios.pendingAction.existingArchived') : undefined,
                } as KoiosResultRef}
                title={t('koios.pendingAction.openExisting')}
              />
            </div>
          )}
        </CalloutBox>
      )}

      {/* Terminal states */}
      {status === 'confirmed' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--color-success-text)', flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Check size={14} /> {t('koios.pendingAction.confirmed')}</span>
          {/* The record the tool created, as the shared deep-link chip (§0B). */}
          {created && <KoiosRefChip item={created} />}
        </div>
      )}
      {/* CALLLIST-KEY-1: a reuse's channel/owner warnings — English server strings,
          never translated (the contract carries them as-is), listed under the chip. */}
      {status === 'confirmed' && warnings && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <GroupLabel>{t('koios.pendingAction.warnings')}</GroupLabel>
          {warnings.map((w, i) => <Caption key={i} as="p" style={{ margin: 0 }}>{w}</Caption>)}
        </div>
      )}
      {status === 'cancelled' && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('koios.pendingAction.cancelled')}</div>
      )}
      {status === 'expired' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--color-warning-text)' }}>
          <AlertTriangle size={14} /> {t('koios.pendingAction.expired')}
        </div>
      )}
      {status === 'error' && (
        <div style={{ fontSize: 12, color: 'var(--color-danger-text)' }}>{t('koios.pendingAction.error')}</div>
      )}

      {/* Actions — hidden once resolved (confirmed/cancelled/expired/error are terminal) */}
      {(status === 'proposed' || status === 'confirming' || status === 'submitting') && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
          {/* Destructive 2nd-step confirm switches to the danger variant; otherwise primary. */}
          <Button variant={action.destructive && status === 'confirming' ? 'danger' : 'primary'}
            size="sm" onClick={confirm} disabled={status === 'submitting' || connectionInactive || gateChecking || !cv.ready}
            aria-describedby={connectionInactive || gateChecking ? 'koios-action-gate-reason' : undefined}>
            {status === 'confirming' ? t('koios.pendingAction.confirmFinal') : t('koios.pendingAction.confirm')}
          </Button>
          <Button variant="secondary" size="sm" onClick={cancel} disabled={status === 'submitting'}>
            {status === 'confirming' ? t('koios.pendingAction.back') : t('koios.pendingAction.cancel')}
          </Button>
          <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
            {confidence && (
              <Caption>{t('koios.pendingAction.confidence.label')}: {confidence}</Caption>
            )}
            <Caption>{countdownText}</Caption>
          </span>
        </div>
      )}
      {/* PROPOSAL-CV-PANEL-1: CV preparation caption and the rejected-override notice (retry allowed). */}
      {cv.host}
      {/* Live region so a screen reader announces the preparing state and the retry hint; it
          mounts only with content, so the card's column gap never carries an empty node. */}
      {(cv.preparing || (cv.overrideInvalid && status === 'proposed')) && (
        <div role="status">
          {cv.preparing && <Caption as="p">{t('notesAssist.proposeCv.preparing')}</Caption>}
          {cv.overrideInvalid && status === 'proposed' && <Caption as="p">{t('notesAssist.execute.declined.proposal_cv_invalid')}</Caption>}
        </div>
      )}
      {/* The gate's reason, in the accessible tree (a disabled button's title is
          not reliably announced) — §3 disabled-with-honest-notice. */}
      {(connectionInactive || gateChecking || capsError) && (status === 'proposed' || status === 'confirming') && (
        <Caption as="p" id="koios-action-gate-reason">
          {connectionInactive ? t('koios.pendingAction.confirmDisabledConnection')
            : gateChecking ? t('koios.pendingAction.connectionCheckLoading')
            : t('koios.pendingAction.connectionCheckUnknown')}
        </Caption>
      )}
    </div>
  )
}
