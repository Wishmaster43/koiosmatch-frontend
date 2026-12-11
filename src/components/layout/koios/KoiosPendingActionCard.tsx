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
import { useTranslation } from 'react-i18next'
import { Check, AlertTriangle } from 'lucide-react'
import { ActionRuleBanner } from '@/components/actionrules'
import Button from '@/components/ui/Button'
import CalloutBox from '@/components/ui/CalloutBox'
import { Caption, GroupLabel } from '@/components/ui/typography'
import SoftChip from '@/components/ui/SoftChip'
import { useNumberFormat } from '@/lib/formatters'
import { useProposalCvConfirm } from './useProposalCvConfirm'
import { usePendingActionConfirm } from './usePendingActionConfirm'
import { KoiosRefChip } from './KoiosResultCards'
import { pageForResultRef } from './koiosResultLinks'
import { entityIconEl } from './koiosEntityIcons'
import { useKoiosToolCapabilities, findToolCapability, KOIOS_CONNECTION_HASH } from './useKoiosToolCapabilities'
import { shapePreviewRows, findOwner, type ShapedPreviewRow } from './pendingPreview'
import { BulkLoggedAsCaption } from './BulkLoggedAsCaption'
import { canonicalToolId } from './koiosToolIds'
import type { KoiosPendingAction, KoiosResultRef } from './koiosTypes'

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

  // The confirm/refusal state machine and countdown live in the hook.
  const { status, remaining, refusedReason, refusedDetail, budget, existingRef, created, warnings, confirm, cancel } =
    usePendingActionConfirm(action, cv, connectionInactive)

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

      {/* K-139: a bulk change is recorded under the requester's name with the KoiosAI suffix. */}
      {canonicalToolId(action.tool ?? '').startsWith('bulk_') && <BulkLoggedAsCaption />}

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
