/**
 * OverviewTab — M9 of the overzicht-layout cluster: the ONE tab that carries
 * ALL match information, so the Relaties tab can go (its candidate/vacancy/
 * client hyperlinks are folded in below, unchanged in behaviour — EntityLink
 * degrades to plain text when an id is absent). MOVED-FROM-OVERVIEW-1
 * (Danny 22-08, "AKKOORD"): the MATCH-ORDINAL-1 (M14/M15) ordinal footnote
 * that used to sit under those relations MOVED to its own Statistieken tab
 * (StatisticsTab), which also shows WHO/WHAT the other matches on each axis
 * are — a bare "2 van 2" told nobody which other match that was.
 * Stays read-only for the DERIVED facts (candidate/vacancy/client/owner/score/
 * stage/created — a match is the continuation of a Hired application, §3B,
 * and owner is already editable via the header's own picker, MATCH-OWNER-1 —
 * making it editable here too would put one field in two places again).
 * Added on top of the facts card: the contract window's duration + progress
 * (M25/M26, MatchDurationBar — renders only once both dates are set), the
 * Koios AI advice block (M18, a pure FE heuristic — buildMatchAdviceInsights,
 * no AI/API call, mirrors every other entity's KoiosAdviceBlock usage),
 * Matchtekst (M17/optie A, MatchTextBlock — customer-facing rich text,
 * OFFERED-IFF-READ: hidden until the fetched payload actually carries the
 * not-yet-existing `match_text` key, ticket MATCH-TEXT-FIELD-1) and — until
 * it is emptied — the RETIRED Opmerkingen field (REMARKS-INTO-NOTES-1,
 * MatchRemarksBlock: read-only legacy content with a move-into-notes action;
 * see that file's header for the decision).
 *
 * OVERZICHT-DATA-1 (overzicht-data cluster follow-up wave): adds branch/
 * vestiging (M19, the DRILLDOWN-VOLGORDE-CANON's own last block, unchanged).
 *
 * MATCH-EDIT-1 (Danny 22-08: "where is the little pencil on a match? I can't
 * change anything???"): contract_type/start_date/end_date/hours_per_week
 * (M1/M2/M3) and cost_center/billing_emails (M28) are now EDITABLE here, in
 * one EditableFieldTable card (Contract/Financieel groups, mirroring the
 * Contract tab's own group titles since these are exactly the fields that
 * used to live there) — and they LEAVE MatchContractSection, so no field
 * renders in two places (§3A). Persisted via the SAME useMatchContract
 * instance/PATCH /matches/{id} the Contract tab uses (measured: the only path
 * that reaches the match's contract layer) — never a second save route. A
 * successful save also patches the parent row's contractType/startDate/
 * endDate (via onUpdate) so the list row never goes stale — MatchDurationBar
 * below is DETAIL-FIRST though: it reads `contract.start_date ?? match.startDate`
 * (same for end_date), so a fresher contract fetch always wins over the possibly
 * stale match.* prop, not the other way round. The other Overview fields
 * (candidate/vacancy/owner/score/stage/created) stay read-only: candidate/
 * vacancy have no server path in MatchRules at all (a match's relations
 * aren't reassignable via PATCH), and owner already has its OWN editable path
 * in the header. Client (customer_id) DOES have a server path — reassigning a
 * placement's customer is a materially bigger, guarded operation
 * (guardCustomerApplicability), now built as its own flow — see MATCH-CLIENT-
 * EDIT below.
 *
 * MATCH-CLIENT-EDIT (K-281, Danny 04-09 "volg je advies"; CMBE GO 05-09): the
 * client row's pencil (matches.update-gated, hidden once locked) opens the
 * customer -> location -> department reassign flow — MatchClientRow.tsx, its
 * own component (§0.3 split: this tab was approaching the 400-line trigger).
 * Once a match carries a live HelloFlex contract (contractStatus !== 'none',
 * or a helloflexContractGuid), MatchClientGuard.php refuses any customer_id/
 * customer_location_id/customer_department_id change at the model level (every
 * write path) — MatchClientRow keeps naming that with the same Caption as
 * before, just hides the pencil alongside it instead of showing a dead one.
 */
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Unplug } from 'lucide-react'
import Button from '@/components/ui/Button'
import SectionCard from '@/components/ui/SectionCard'
import SharedBranchSection from '@/components/drawer/BranchSection'
import { useDateFormat } from '@/lib/datetime'
import { useAuth } from '@/context/AuthContext'
import EntityLink from '@/components/ui/EntityLink'
import KoiosAdviceBlock from '@/components/ai/KoiosAdviceBlock'
import { useMatchAdvice } from '@/lib/useMatchAdvice'
import { useKoiosAdviceRun } from '@/lib/useKoiosAdviceRun'
import { adviceInsightRows } from '@/lib/koiosAdviceInsight'
import EditableFieldTable from '@/components/forms/EditableFieldTable'
import type { FieldRow } from '@/components/forms/EditableFieldTable'
import { useContractTypes } from '@/lib/useContractTypes'
import { notifySuccess, notifyError } from '@/lib/notify'
import ScorePill from '../ScorePill'
import { useMatchStopReasons } from '@/hooks/useMatchStopReasons'
import { useMatchContract, type MatchContractPatch } from '../hooks/useMatchContract'
import { parseEmails, numOrNull } from './matchContractFieldUtils'
import { buildMatchAdviceInsights } from './matchAiInsights'
import MatchDurationBar from './MatchDurationBar'
import MatchTextBlock from './MatchTextBlock'
import MatchRemarksBlock from './MatchRemarksBlock'
import MatchRenewalsBlock from './MatchRenewalsBlock'
import MatchClientRow from './MatchClientRow'
import { Field } from './MatchFieldRow'
import { dash } from '@/components/drawer/fieldRowCanon'
import type { MatchRow, MatchContractForm } from '@/types/match'
import { useLookupsOptional } from '@/context/LookupsContext'
import { useSeedLabel } from '@/lib/useSeedLabel'
import { extractApiError } from '@/lib/extractApiError'

// Render a plain text value, or an em dash when empty (never blank per §3 states).
function textOrDash(value: string): ReactNode {
  return value && value !== '—' ? value : <span style={{ color: 'var(--text-muted)' }}>—</span>
}

interface OverviewTabProps {
  match: MatchRow
  onUpdate?: (id: MatchRow['id'], patch: Partial<MatchRow>) => void
  // REMARKS-INTO-NOTES-1: switches the drawer to the Notes tab after a legacy
  // remark was moved into a note, so the recruiter sees where it landed.
  onOpenNotes?: () => void
}

// See the file's top doc above; the one overview tab carrying all match facts, read-only except where noted.
export default function OverviewTab({ match, onUpdate, onOpenNotes }: OverviewTabProps) {
  const { t } = useTranslation(['matches', 'candidates'])
  const { formatDate } = useDateFormat()
  // KOIOS-ADVIES-OVERAL-1: the SAME resolver the matches table's Koios column
  // uses — the advisory block below prepends its advice so the two never disagree.
  const resolveAdvice = useMatchAdvice()
  // S1 K-266/K-267: the "Advies vernieuwen" button is gated on matches.update
  // AND the koios_ai module (EnsureTenantModule on the route — a Core tenant
  // with only koios_assist gets a 403, so the button must not even render for
  // it; mirrors WhatsAppPage's plain hasModule gate) and starts a REAL AI call
  // (API-CREDITS-1).
  const authForAdvice = useAuth()
  const canUpdateAdvice = (authForAdvice?.hasPermission?.('matches.update') ?? false) && (authForAdvice?.hasModule?.('koios_ai') ?? false)
  // MATCH-EDIT-1: contract_type is a tenant lookup (mirrors the Contract tab's
  // own dropdown) — never a hardcoded option list.
  const { types: contractTypes } = useContractTypes()
  // MATCH-DRILL-2: the tenant's termination-reason lookup, to resolve the raw
  // stop_reason slug to its label — falls back to the label the read-back
  // itself already carries, then the raw slug, so a stale/deleted lookup entry
  // never blanks the line (§3B "nothing hardcoded", but never a dead end either).
  const { reasons: stopReasons } = useMatchStopReasons()
  // M3/M28/M12 + MATCH-EDIT-1: the contract/financial layer is DETAIL-only (§8 —
  // never on the list row), so this tab fetches (and now edits) it itself, same
  // as every other lazy per-tab fetch in this drawer (§0.19 abort/alive-guard
  // lives inside the hook). ONE instance for the whole tab: MatchRemarksBlock
  // (M29), MatchTextBlock (M17) and the Contract/Financieel card below all
  // reuse this same data/save pair instead of opening a second GET
  // /matches/{id} — a second hook instance here would be a genuine duplicate
  // fetch, not the "one per tab" pattern the comment above describes.
  const { data: contract, loading: contractLoading, error: contractError, unavailable: contractUnavailable,
    retry: retryContract, revertTick, save: saveContract, matchTextPresent,
    termination, koiosAiAdvice: contractKoiosAiAdvice } = useMatchContract(match.id, onUpdate)
  // S1 repair MUST-FIX 2: the LIST row's own koiosAiAdvice is compact
  // (verdict+score only, MatchListResource) — the contract fetch above hits
  // MatchDetailResource, which carries the FULL block, so it wins once loaded.
  // Deep-link (which fetches the detail directly) and a plain row-click (which
  // starts from the compact list row) now converge on the SAME card the
  // moment this tab's own contract fetch lands, instead of disagreeing.
  const currentAdvice = contractKoiosAiAdvice ?? match.koiosAiAdvice
  const { request: requestAdvice, pending: advicePending, notice: adviceNotice, freshAdvice }
    = useKoiosAdviceRun('matches', match.id, currentAdvice?.runId)

  // MATCH-EDIT-1: the six fields that used to live on the Contract tab — now
  // editable here, grouped under that tab's OWN "Contract"/"Financieel" titles
  // (one source per label §11 — these are exactly the fields that moved)
  // contract_type is optional → the real VAC-CLEAR-1 clear-cross via the table's
  // `clearable` passthrough (Opus round 22-08: the earlier injected "none" option
  // leaked its label into read mode where every sibling empty renders a dash).
  // MATCH-CONTRACTFORM-EDIT-1 (Danny 04-12: "ik wijzig contractvorm maar zie het niet terug
  // in de tabel"): the Contractvorm AXIS (candidateTypes lookup, the matches table column)
  // is editable here next to the contract TYPE, so the two never get confused again; a seeded
  // form renders in the user language, a tenant value as typed (same resolver as the chip).
  const candidateTypes = useLookupsOptional()?.candidateTypes ?? []
  const seedLabel = useSeedLabel()
  const contractFields: FieldRow[] = [
    { key: 'contract_form', label: t('drawer.contract.contractForm'), type: 'select', clearable: true,
      options: candidateTypes.map(ct => ({ value: ct.value, label: seedLabel('candidateTypes', { value: ct.value, label: ct.label }) })),
      group: t('drawer.contract.groupContract') },
    { key: 'contract_type', label: t('drawer.contract.contractType'), type: 'select', clearable: true,
      options: contractTypes.map(c => ({ value: c, label: c })),
      group: t('drawer.contract.groupContract') },
    { key: 'start_date', label: t('drawer.contract.startDate'), type: 'date', group: t('drawer.contract.groupContract') },
    { key: 'end_date', label: t('drawer.contract.endDate'), type: 'date', group: t('drawer.contract.groupContract') },
    { key: 'hours_per_week', label: t('drawer.contract.hoursPerWeek'), inputType: 'number', group: t('drawer.contract.groupContract') },
    { key: 'cost_center', label: t('drawer.contract.costCenter'), group: t('drawer.contract.groupFinancial') },
    { key: 'purchase_order_number', label: t('drawer.contract.purchaseOrderNumber'), group: t('drawer.contract.groupFinancial') },
    // billing_emails is a multi-line LIST (one address per line) — the shared
    // textarea row deliberately renders label-above/full-width (same as it did on
    // the Contract tab); the label-left canon governs single-value field rows.
    { key: 'billing_emails_text', label: t('drawer.contract.billingEmails'), type: 'textarea', group: t('drawer.contract.groupFinancial') },
  ]
  const contractValues: Record<string, unknown> = {
    contract_form: contract.contractForm?.value ?? '',
    contract_type: contract.contract_type ?? '',
    start_date: contract.start_date ?? '',
    end_date: contract.end_date ?? '',
    hours_per_week: contract.hours_per_week ?? '',
    cost_center: contract.cost_center ?? '',
    purchase_order_number: contract.purchase_order_number ?? '',
    billing_emails_text: contract.billing_emails.join('\n'),
  }
  // Map the UI draft back to the PATCH body and persist through the SAME
  // useMatchContract instance the Contract tab uses (measured: the only path
  // that reaches PATCH /matches/{id} for this layer) — never a second save route.
  const handleSaveContract = async (v: Record<string, unknown>) => {
    const patch: MatchContractPatch = {
      contract_form:  (v.contract_form as string) || null,
      contract_type:  (v.contract_type as string) || null,
      start_date:     (v.start_date as string) || null,
      end_date:       (v.end_date as string) || null,
      hours_per_week: numOrNull(v.hours_per_week),
      cost_center:    (v.cost_center as string) || null,
      purchase_order_number: ((v.purchase_order_number as string) ?? '').trim() || null,
      billing_emails: parseEmails(String(v.billing_emails_text ?? '')),
    }
    try {
      const saved = await saveContract(patch)
      // Keep the list row in sync; MatchDurationBar below reads the contract
      // fetch DETAIL-FIRST (with match.* as fallback), so both stay fresh.
      // The Contractvorm chip takes the server-resolved value, else the lookup row the user picked.
      const picked = candidateTypes.find(ct => ct.value === patch.contract_form)
      const contractForm: MatchContractForm | null = saved?.contractForm
        ?? (picked ? { value: picked.value, label: picked.label, color: picked.color } : null)
      onUpdate?.(match.id, {
        contractForm,
        contractType: patch.contract_type ?? null,
        startDate: patch.start_date ?? null,
        endDate: patch.end_date ?? null,
      })
      notifySuccess(t('drawer.contract.saved'))
    } catch (err) {
      notifyError(extractApiError(err, t('drawer.contract.saveError')))
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Danny 27-07 ("achtergrond kleur???"): this card was hand-rolled with
          background --bg (the grey page tint) and its own bold title, so the match
          drawer was the only one with a tinted panel. It now uses the shared
          SectionCard — same border/radius, --surface background, grey uppercase
          title outside the block — exactly like every other drawer. */}
      <SectionCard title={t('drawer.sectionDetails')}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Field label={t('drawer.fields.candidate')}>
            {match.candidate && match.candidate !== '—'
              ? <EntityLink page="candidates" id={match.candidateId} title={t('drawer.openCandidate')}>{match.candidate}</EntityLink>
              : dash}
          </Field>
          <Field label={t('drawer.fields.vacancy')}>
            {match.vacancy && match.vacancy !== '—'
              ? <EntityLink page="vacancies" id={match.vacancyId} title={t('drawer.openVacancy')}>{match.vacancy}</EntityLink>
              : dash}
          </Field>
          {/* MATCH-CLIENT-EDIT (K-281): the client row + its own reassign flow
              (pencil -> customer/location/department cascade -> confirm -> PATCH),
              its own component (see file header). */}
          <MatchClientRow match={match} onUpdate={onUpdate} />
          <Field label={t('drawer.fields.owner')}>{textOrDash(match.owner)}</Field>
          <Field label={t('drawer.fields.score')}><ScorePill value={match.score} /></Field>
          {/* MATCHES 18 + punt 2 (21-08): the fase derives from the application
              this match grew out of — a DIRECT match has none, and a dash row
              that can never be filled is dead weight, so the row only renders
              when a stage actually exists. */}
          {match.stage && (
            // SCHERMWAARHEID-1 canon: a drilldown field card holds plain text, never
            // a chip — the stage chip face stays on MatchesTable's own column.
            <Field label={t('drawer.fields.stage')}>{match.stage}</Field>
          )}
          <Field label={t('drawer.fields.created')}>{formatDate(match.date)}</Field>
          {/* MATCH-DRILL-2: a calm reason line after termination — the label
              resolves through the tenant's stop-reason lookup, falling back to
              the read-back's own label, then the raw slug (never a blank
              value once a match actually carries a stop_reason). Rendered
              only when the match was actually terminated — never a dash row
              that can never be filled. */}
          {(() => {
            // Detail payload first (the LIST row never carries the termination
            // block, MatchListResource emits only the flat label); the mapped
            // row values remain the in-session fallback right after terminating.
            const stopReason = termination?.stopReason ?? match.stopReason
            const stopLabel = termination?.stopReasonLabel ?? match.stopReasonLabel
            const when = termination?.terminatedAt ?? termination?.effectiveDate
              ?? match.terminatedAt ?? match.terminationEffectiveDate ?? null
            if (!stopReason && !stopLabel) return null
            const reason = stopReasons.find(r => r.value === stopReason)?.label ?? stopLabel ?? stopReason
            return (
              <Field label={t('drawer.fields.terminated')}>
                {when
                  ? t('drawer.terminate.reasonLine', { date: formatDate(when), reason })
                  : t('drawer.terminate.reasonLineNoDate', { reason })}
              </Field>
            )
          })()}
          {/* MATCH-DRILL-2: renewal count — canon: a counter never renders "0",
              so this row only mounts once the match has actually been renewed. */}
          {(() => {
            // Same detail-first resolution as the reason line above.
            const renewals = termination?.renewalCount ?? match.renewalCount ?? 0
            return renewals > 0 && (
              <Field label={t('drawer.fields.renewals')}>
                {t('drawer.renew.renewalCount', { count: renewals, ordinal: true })}
              </Field>
            )
          })()}
        </div>
      </SectionCard>

      {/* M25/M26: contract window duration + progress — only once both dates are set.
          WALKTHROUGH-2108: prefer the DETAIL fetch's dates once loaded (mirrors the
          termination detail-first pattern above) — the list row's match.* can be stale
          right after a date edit lands server-side, before the list itself re-fetches. */}
      <MatchDurationBar
        startDate={contract.start_date ?? match.startDate}
        endDate={contract.end_date ?? match.endDate} />

      {/* MATCH-EDIT-1: contract_type/start_date/end_date/hours_per_week (Contract)
          and cost_center/billing_emails (Financieel) — now EDITABLE here, one
          pencil governs both groups (mirrors MatchContractSection's own
          titleless-grouped pencil). FOUR states before any edit control (§3,
          Opus round 22-08): an editable card seeded from a FAILED fetch renders
          blank and one save then null-wipes all six stored fields — so the
          unavailable/error gates mirror the Contract tab's own, and the pencil
          only exists once real data is on screen. Archived matches are
          read-only here, same as every other edit surface in this drawer. */}
      {contractLoading ? (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '10px 2px' }}>{t('drawer.contract.loading')}</div>
      ) : contractUnavailable ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, color: 'var(--text-muted)', padding: '10px 2px' }}>
          <Unplug size={14} />
          <span>{t('drawer.contract.unavailable')}</span>
        </div>
      ) : contractError ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, color: 'var(--color-danger-text)', padding: '10px 2px' }}>
          <span>{t('drawer.contract.error')}</span>
          <Button variant="secondary" size="sm" onClick={retryContract}>{t('common:error.retry')}</Button>
        </div>
      ) : (
        <>
          <EditableFieldTable key={`${match.id}-${revertTick}`} fields={contractFields} value={contractValues}
            onSave={match.archived ? undefined : handleSaveContract} />
          {/* K-249 C.4: read-only — where the frozen cost_center/billing_emails snapshot
              was copied from at creation (department/location/customer; 'manual' only when
              supplied explicitly at creation — an edit here does not change it). Sits right
              under the Financieel group it explains (EditableFieldTable has no read-only row). */}
          <Field label={t('drawer.contract.billingSource')}>
            {contract.billing_source ? t(`drawer.contract.billingSourceValues.${contract.billing_source}`) : dash}
          </Field>
        </>
      )}

      {/* MATCH-RENEWAL-1: renewal history chain — compact block showing each renewal.
          Only renders when termination data is loaded and renewals exist. */}
      {!contractLoading && termination?.renewals && termination.renewals.length > 0 && (
        <MatchRenewalsBlock renewals={termination.renewals} />
      )}

      {/* DRILLDOWN-VOLGORDE-CANON (Danny 21-08): information → TEXT with pop-out
          → Koios AI → branch. So the match text sits before the Koios block. */}
      {/* M17/optie A: Matchtekst — OFFERED-IFF-READ, hidden until the backend
          payload actually carries the `description` key (see file header). Koios
          assist + dictation ride the editor's own toolbar (RichTextAssistBar),
          so no per-block AI wiring is needed here anymore. */}
      <MatchTextBlock matchId={match.id} value={contract.description} present={matchTextPresent} loading={contractLoading} save={saveContract} />

      {/* M18: Koios AI advice — the table-identical advice row first (KOIOS-ADVIES-
          OVERAL-1; [] when there is none), then the score/contract-window heuristics. */}
      <KoiosAdviceBlock namespace="matches"
        insights={[...adviceInsightRows(resolveAdvice(match)), ...buildMatchAdviceInsights(match, t)]}
        contextRef={match.id ? { type: 'match', id: String(match.id), label: '' } : undefined}
        aiAdvice={freshAdvice !== undefined ? freshAdvice : currentAdvice}
        onRequestAdvice={canUpdateAdvice ? requestAdvice : undefined}
        advicePending={advicePending}
        adviceNotice={adviceNotice}
      />

      {/* REMARKS-INTO-NOTES-1: the retired Opmerkingen field. Mounted only while it
          still holds content (read-only + move-into-notes), so Matchtekst above is
          the one free-text surface — and so the block's note-type lookup is never
          fetched for the overwhelming majority of matches that have no remark left.
          Shares the contract fetch/save above — no second GET. */}
      {contract.remarks ? (
        <MatchRemarksBlock remarks={contract.remarks} loading={contractLoading} save={saveContract}
          matchId={match.id} onOpenNotes={onOpenNotes} />
      ) : null}

      {/* DRILLDOWN-VOLGORDE-CANON: vestiging LAST — the shared branch block in
          display-only mode (M19 label reuse from the candidates namespace). */}
      <SharedBranchSection readOnly label={t('candidates:matchesView.branch')}
        emptyLabel={t('candidates:sections.branchEmpty')}
        branches={match.branchName ? [{ name: match.branchName }] : []} />
    </div>
  )
}
