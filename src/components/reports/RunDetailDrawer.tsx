/**
 * RunDetailDrawer — slide-over showing one workflow run: its status, key metrics,
 * a timeline of run metadata and the per-step INPUT/OUTPUT list (via RunStepList).
 * Shared by the global RunsTable and the workflow editor's history view so the
 * run drill-down is defined once (§3A). Focus is trapped while open.
 */
import { useState, useEffect, useCallback } from 'react'
import api from '@/lib/api'
import { resolveWorkflowBaseURL } from '@/lib/workflowApi'
import { useTranslation } from 'react-i18next'
import { useWorkflowDisplayName } from '@/lib/useWorkflowDisplayName'
import { Zap, Clock } from 'lucide-react'
import { formatDT, formatDuration, StatusBadge, DryRunBanner } from './runFormat'
// GETALLEN-1: formatDuration's own seconds path is locale-aware — pass the active locale.
import { useLocale } from '@/lib/datetime'
import { blockedReason } from './blockedReason'
import { runReasonLabel } from './runReason'
import ReportDrawerChrome from './ReportDrawerChrome'
import { DrawerErrorBlock } from './DrawerErrorBlock'
import CalloutBox from '@/components/ui/CalloutBox'
import RunStepList from './RunStepList'
import RunLineage from './RunLineage'
import { StopRunButton, CANCELLABLE } from '@/components/layout/workflow/runControl'
import { GroupLabel, Mono, Caption, PageTitle } from '@/components/ui/typography'
import ReportStatStrip from './ReportStatStrip'
import { runSubjectTile } from './runSubjectTile'
import { formatNumber } from '@/lib/formatters'
import CopyIconButton from '@/components/ui/CopyIconButton'
import type { RunRow } from '@/types/reports'

// Slide-over for one workflow run: header/status/metrics, a timeline of run
// metadata, lineage and the per-step input/output list; polls while live.
export default function RunDetailDrawer({ run, onClose, zIndex }: {
  run: RunRow
  onClose: () => void
  // Optional stacking level for a caller that opens this drawer above a modal (assist results, workflow history).
  zIndex?: number
}) {
  const { t } = useTranslation('reports')
  // WORKFLOW-NAME-RAW-SCREENS-FE-1: the title shows the seeded workflow name in the user language (through template_key).
  const displayNameOf = useWorkflowDisplayName()
  const locale = useLocale()
  // Live view (WF-R3): while the run is RUNNING/WAITING, poll its workflow's run
  // list every 3s so pending/running step states and attempts update in place.
  const [live, setLive] = useState<RunRow | null>(null)
  // RUN-CONTROL-1: the stop button's backend reason (e.g. 422 "already finished").
  const [stopError, setStopError] = useState<string | null>(null)
  const shown = live ?? run

  // K-254 (WF-RELATIONS-FE-2): the run DETAIL carries fields the list row never
  // does (parent_run_id/parent_workflow_id/call_chain/child_runs) — fetched once
  // on open, quiet on failure (the drawer already works without it). Detail wins
  // over the list row for these specific keys only.
  const [detail, setDetail] = useState<RunRow | null>(null)
  useEffect(() => {
    if (run.id == null) return
    let alive = true
    // Promise.resolve(...) so a test double that doesn't return a promise (or
    // throws synchronously) never crashes the effect — quiet on failure by design.
    Promise.resolve(api.get(`/workflow-runs/${run.id}`, { baseURL: resolveWorkflowBaseURL() })).then(res => {
      if (!alive) return
      const body = res?.data as { data?: RunRow } | RunRow | undefined
      const row = ((body as { data?: RunRow })?.data ?? body) as RunRow | undefined
      if (row) setDetail(row)
    }).catch(() => {})
    return () => { alive = false }
  }, [run.id])
  const enriched: RunRow = {
    ...shown,
    parent_run_id: detail?.parent_run_id ?? shown.parent_run_id,
    parent_workflow_id: detail?.parent_workflow_id ?? shown.parent_workflow_id,
    call_chain: detail?.call_chain ?? shown.call_chain,
    child_runs: detail?.child_runs ?? shown.child_runs,
  }

  // One fetch of this run's fresh row — shared by the poll interval AND the
  // immediate refresh right after a successful stop (no waiting out the 3s tick).
  // Resolves the fresh row (or undefined) so callers can react to its status.
  const fetchLive = useCallback(async (): Promise<RunRow | undefined> => {
    if (run.workflow_id == null) return undefined
    try {
      const res = await api.get(`/workflows/${run.workflow_id}/runs`, { baseURL: resolveWorkflowBaseURL() })
      const body = res.data as { data?: RunRow[] } | RunRow[] | undefined
      const rows = (Array.isArray(body) ? body : body?.data ?? []) as RunRow[]
      const fresh = rows.find(r => String(r.id) === String(run.id))
      if (fresh) setLive(fresh)
      return fresh
    } catch {
      return undefined
    }
  }, [run.id, run.workflow_id])

  // Poll every 3s only while the opened run is still in a cancellable (live)
  // state; the interval stops itself the moment a poll sees a terminal status.
  useEffect(() => {
    setLive(null)
    if (!CANCELLABLE.has(String(run.status))) return
    const timer = setInterval(() => {
      fetchLive().then(fresh => { if (fresh && !CANCELLABLE.has(String(fresh.status))) clearInterval(timer) })
    }, 3000)
    return () => clearInterval(timer)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.id, run.status, run.workflow_id])

  // After a successful stop: drop any prior error and refresh immediately so the
  // badge/step list reflect `cancelled` right away instead of on the next tick.
  const handleStopped = useCallback(() => {
    setStopError(null)
    fetchLive()
  }, [fetchLive])

  const steps = shown.step_results ?? shown.steps ?? []

  // RUN-TITLE-VISIBLE-1 (Danny 04-12, following the 03-12 advice): the workflow name in the user language, shown
  // in the header like the sibling report drawers do, not only as the dialog's accessible name.
  const title = displayNameOf(run.workflow_name, run.template_key) ?? t('runs.drawer.workflowFallback', { id: run.workflow_id ?? run.id })

  // Header meta: visible title + status badge + stop button + timestamp + error.
  const headerMeta = (
    <div>
      <PageTitle as="div" style={{ marginBottom: 6 }}>{title}</PageTitle>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        {/* F7: the badge's own title/sr-only text carries the block reason on a
            blocked run — read from the capped step, not the still-empty error_message. */}
        <StatusBadge status={shown.status} reason={blockedReason(shown, t)} />
        {/* RUN-CONTROL-1: this Make-style inspector stays read-only otherwise —
            the stop button is the one exception for a still-live run. */}
        {CANCELLABLE.has(String(shown.status)) && shown.id != null && (
          <StopRunButton runId={shown.id} compact onStopped={handleStopped} onError={setStopError} />
        )}
      </div>
      {/* ATOM-SCALE-1 touch rule: the started-at line is a Caption, not a hand-sized 12px span. */}
      <Caption as="div">
        {t('runs.drawer.startedColon')} {formatDT(shown.started_at ?? shown.created_at)}
      </Caption>
      {/* RUN-REASON-I18N-1: the run-level reason the engine skipped/stopped this
          run (N-006) — translated to a sentence (never the raw code), muted,
          danger-toned only on a failed run; the blocked-run warning callout
          below stays the capped-step case. */}
      {shown.reason && (
        <Caption as="div" style={shown.status === 'failed' ? { color: 'var(--color-danger-text)', marginTop: 4 } : { marginTop: 4 }}>
          {t('runs.reasonLabel')}: {runReasonLabel(shown.reason, t)}
        </Caption>
      )}
      {stopError && (
        <Caption as="div" style={{ color: 'var(--color-danger-text)', marginTop: 4 }}>{stopError}</Caption>
      )}
    </div>
  )

  // RUN-COUNT-LABEL-1: label + value + icon of the count tile, from the run's start step.
  const subjectTile = runSubjectTile(shown, shown.step_results ?? shown.steps ?? [], t)

  // Header icon: Zap workflow icon.
  const headerIcon = <Zap size={15} color="var(--color-primary)" />

  return (
    <ReportDrawerChrome zIndex={zIndex}
      title={title}
      headerIcon={headerIcon}
      headerMeta={headerMeta}
      onClose={onClose}
    >
      {/* Metrics */}
      <ReportStatStrip cellPadding="10px 0" style={{ borderBottom: '1px solid var(--border)', margin: '-16px -20px 20px -20px', paddingLeft: 20, paddingRight: 20 }}
        items={[
          // RUN-COUNT-LABEL-1: the count is named after the start module's entity (shared helper).
          { label: subjectTile.label, value: typeof subjectTile.value === 'number' ? formatNumber(subjectTile.value, locale) : subjectTile.value, icon: subjectTile.Icon },
          { label: t('runs.drawer.duration'),   value: formatDuration(shown.duration_ms ?? shown.duration, locale), icon: Clock },
        ]} />

      {/* WF-DRYRUN-FE-1: dry-run banner — only when the RUN-LEVEL flag says so
          (never derived from context, which mutates step-to-step). */}
      {shown.dry_run && <div style={{ marginBottom: 16 }}><DryRunBanner /></div>}

      {/* Timeline */}
      <GroupLabel style={{ marginBottom: 10 }}>
        {t('runs.drawer.timeline')}
      </GroupLabel>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 20 }}>
        {[
          { label: t('runs.drawer.started'),   value: formatDT(shown.started_at  ?? shown.created_at) },
          { label: t('runs.drawer.finished'),  value: formatDT(shown.finished_at ?? shown.completed_at) },
          { label: t('runs.drawer.trigger'),   value: shown.trigger ?? shown.trigger_type },
          { label: t('runs.drawer.createdBy'), value: shown.triggered_by ?? shown.user_name },
          // WF-LOG-WHO-1 (Danny 22-07): the run's subject candidate — name + display ref.
          { label: t('runs.drawer.candidate'), value: shown.candidate
              ? `${shown.candidate.name || '—'}${shown.candidate.reference_number ? ` (${shown.candidate.reference_number})` : ''}`
              : null },
          // RUN-GUID-1 (Danny 23-07 "GUID ID ERBIJ"): the run's GUID, monospace +
          // click-to-copy, so a run is referable in support/debug conversations.
          { label: t('runs.drawer.runId'), value: shown.id != null ? String(shown.id) : null, mono: true },
        ].filter(r => r.value && r.value !== '—').map(r => (
          <div key={r.label} style={{ display: 'flex', gap: 8, padding: '7px 0',
                                      borderBottom: '1px solid var(--hover-bg)' }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', width: 140, flexShrink: 0 }}>{r.label}</span>
            {'mono' in r && r.mono ? (
              // Shared CopyIconButton (already used elsewhere in this folder for
              // address copy) — replaces the old raw <button> whose disable reason
              // was "out of this task's scope", which r7 rules out as a necessity reason.
              <CopyIconButton value={String(r.value)} label={t('runs.drawer.copyId')}
                copiedLabel={t('runs.drawer.copiedId')}
                style={{ fontSize: 11.5, color: 'var(--text)', wordBreak: 'break-all' }}>
                <Mono>{r.value}</Mono>
              </CopyIconButton>
            ) : (
              <span style={{ fontSize: 12, color: 'var(--text)' }}>{r.value}</span>
            )}
          </div>
        ))}
      </div>

      {/* WF-RELATIONS-FE-1: the call-chain lineage — renders nothing for a
          root-level run (no parent), the honest empty case. */}
      <RunLineage run={enriched} />

      {/* Step results with expandable INPUT/OUTPUT */}
      {steps.length > 0 && (
        <>
          <GroupLabel style={{ marginBottom: 10 }}>
            {t('runs.drawer.stepResults')} ({steps.length})
          </GroupLabel>
          <div style={{ marginBottom: 20 }}>
            <RunStepList steps={steps} />
          </div>
        </>
      )}

      {/* F7: a blocked run gets its own warning-toned callout (it is a connector
          cap, not a failed step) instead of the danger-tinted error block. Reason
          comes from blockedReason() (the capped step) — run.error_message stays
          empty for a blocked run today (BE gap, RunPresenter only reads 'failed'
          log rows; hash-back open with CMBE). */}
      {shown.status === 'blocked' && blockedReason(shown, t) ? (
        <CalloutBox variant="warning" title={t('runs.drawer.blockedReason')}>
          {blockedReason(shown, t)}
        </CalloutBox>
      ) : shown.error_message && (
        <DrawerErrorBlock label={t('runs.drawer.error')} message={shown.error_message} />
      )}
    </ReportDrawerChrome>
  )
}
