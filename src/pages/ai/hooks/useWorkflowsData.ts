/**
 * Workflow list data + mutations. Loads workflows/folders from the API (the
 * backend persists the full graph — steps[].id/position/connections — since
 * C-27), falls back to the localStorage graph cache only for a workflow whose
 * server copy carries no edges (pre-C-27 saves), and exposes
 * save/run/toggle-status/folder CRUD, plus
 * WF-EDITOR-DEEPLINK-1's `openEditorById`/`notFoundId` (open by id alone,
 * resolved against the loaded list — honest not-found if it never resolves).
 * Extracted from WorkflowsPage so the page stays a thin container (§3A); this
 * hook owns everything that talks to the backend or localStorage for this page.
 */
import { useState, useEffect, useRef, useCallback } from 'react'
import { notify, notifyError } from '@/lib/notify'
import { useTranslation } from 'react-i18next'
import api, { unwrap, unwrapList } from '@/lib/api'
import { withIdempotencyKey } from '@/lib/idempotency'
import { useAuth } from '@/context/AuthContext'
import { useConfirm } from '@/hooks/useConfirm'
import { apiErrorCode, apiErrorMessage, notifyApiError, SYSTEM_WORKFLOW_LOCKED } from '@/lib/extractApiError'
import { useWorkflowDisplayName } from '@/lib/useWorkflowDisplayName'
import { resolveWorkflowBaseURL } from '@/lib/workflowApi'
import { normalizeWorkflow, denormalizeWorkflow } from '../data/workflowMap'
import { useWorkflowFolderActions } from './useWorkflowFolderActions'
import { saveSystemWorkflow } from '@/components/layout/workflow/systemWorkflowSave'
import type { Workflow, RawWorkflow } from '@/types/workflow'
import type { WorkflowFolder } from './useWorkflowFolderActions'
import { canDo } from '@/lib/access'
import { queryClient } from '@/lib/queryClient'
import { pollWithBackoff } from '@/lib/pollWithBackoff'
import { REPORT_LIST_KEY } from '@/components/reports/useReportList'

// The folder types live with the folder actions; re-exported so every importer keeps this path.
export type { WorkflowFolder, FolderId } from './useWorkflowFolderActions'

// Backoff for the post-run refresh: ~108 s of reads while a queued run is still moving.
export const RUN_LANDED_POLL_DELAYS_MS = [3000, 5000, 8000, 12000, 20000, 30000, 30000]
const ACTIVE_RUN_STATUSES = new Set(['pending', 'queued', 'running', 'waiting'])

// A run has landed when its row shows a terminal status, or (no status sent) a newer stamp than before the run.
function runLanded(row: Workflow | undefined, timeBefore: unknown): boolean {
  const lastRun = row?.last_run
  if (!lastRun) return false
  if (typeof lastRun.status === 'string') return !ACTIVE_RUN_STATUSES.has(lastRun.status)
  return lastRun.time !== timeBefore
}

// Fetches workflows/folders and exposes every mutation the page needs.
// `showArchived` drives the fetch (soft-deleted rows, C-27-workflow).
export function useWorkflowsData(showArchived: boolean) {
  const { t } = useTranslation(['workflows', 'common'])
  // LOOKUP-I18N-1 / WORKFLOW-DISPLAY-NAME-HELPER-FE-1: the archive confirm names the workflow in the user language through
  // the one shared display-name hook, so the name they see there matches the row they clicked.
  const displayNameOf = useWorkflowDisplayName()
  // WORKFLOW-PERMS-1 (BE 29b86bd4): folder writes, restore and unmark are workflows.update-
  // gated now (settings.* no longer gates those routes); canDo stays open until the
  // family is seeded, exact once it is (lib/access).
  const auth = useAuth()
  const canManageFolders = canDo(auth, 'workflows', 'update')
  const [workflows, setWorkflows] = useState<Workflow[]>([])
  const [folders,   setFolders]   = useState<WorkflowFolder[]>([])
  const [loading,   setLoading]   = useState(true)
  // C-16: a failed /workflows fetch used to fall back to [] silently (indistinguishable
  // from "no workflows yet"). Track it explicitly so the page can show a real error +
  // retry instead of a misleading empty state. The folders sidebar is secondary data —
  // its own failure still degrades quietly to an empty sidebar.
  const [error,     setError]     = useState(false)
  const [fetchTick, setFetchTick] = useState(0)
  const [editingWorkflow, setEditingWorkflow] = useState<Workflow | null>(null)
  // RUN-CONTROL-1: after a 409 "already running", open the editor focused on that run.
  const [focusRunId, setFocusRunId] = useState<string | number | null>(null)
  // WF-EDITOR-DEEPLINK-1: an id the URL/a cross-page link asked to open that the
  // loaded list doesn't (yet) have — resolved once the list finishes loading (see
  // the effect below); still unresolved after that is the honest not-found state.
  const [pendingOpenId, setPendingOpenId] = useState<string | null>(null)
  const [notFoundId,    setNotFoundId]    = useState<string | null>(null)
  // House confirmation dialog (§0 restschuld) — replaces the native window.confirm() below.
  const { confirm, dialog } = useConfirm()
  // The folder layer (selection, drag target, create/delete/move) lives in its own hook; its result is spread into the return below.
  const folderActions = useWorkflowFolderActions({ workflows, setWorkflows, setFolders, canManageFolders, confirm })

  // The actual list+folders fetch, extracted so handleRun/handleRunBulk can
  // AWAIT a real reload directly (N007-POINT3-FIX-1) instead of only bumping
  // fetchTick and hoping the effect below lands before the caller resolves.
  // `aliveRef` guards against setState after this hook's own unmount; the
  // mount/showArchived-driven effect below also races a STALE earlier call
  // against a fresher one via `callIdRef`.
  const aliveRef = useRef(true)
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false } }, [])
  const callIdRef = useRef(0)
  // Latest loaded list for the run-landed poll, written by loadList itself (never during render).
  const workflowsRef = useRef<Workflow[]>([])
  // N007-POINT3-FIX-1 verifier fix: `silent` skips the loading/error flip so a
  // post-run refetch never swaps the whole list for a spinner (WorkflowsListPanel
  // unmounts every row on `loading`, which destroyed the running/justRan state —
  // the Run button never showed its "done" flash and remounted plainly enabled).
  const loadList = useCallback(async (archived: boolean, opts?: { silent?: boolean }) => {
    const callId = ++callIdRef.current
    if (!opts?.silent) { setLoading(true); setError(false) }
    const [wfResult, folderResult] = await Promise.allSettled([
      api.get('/workflows', { params: archived ? { include_archived: 1 } : {} }),
      api.get('/workflow-folders'),
    ])
    // A STALE call (a fresher one started after this one) never overwrites state.
    if (!aliveRef.current || callIdRef.current !== callId) return
    if (wfResult.status === 'rejected') {
      // The primary list failed to load — a real error, not "no workflows yet".
      setError(true)
      setWorkflows([])
    } else {
      const wfs = unwrapList<RawWorkflow>(wfResult.value).rows.map(normalizeWorkflow)
      // The backend persists the graph (C-27 landed); the localStorage cache
      // only steps in for a workflow whose SERVER copy carries no edges (saved
      // pre-C-27). Cached steps are self-consistent (node ids match edge
      // source/target), so use them wholesale — merging with server ids would mismatch.
      const merged = wfs.map((wf: Workflow) => {
        const serverHasGraph = wf.steps.some(s => Array.isArray(s.next) && s.next.length)
        if (serverHasGraph) return wf           // backend already stores the graph → trust it
        const raw = localStorage.getItem(`wf_graph_${wf.id}`)
        if (!raw) return wf
        try {
          const cachedSteps = JSON.parse(raw)
          return { ...wf, steps: cachedSteps }  // cached steps have consistent ids + next[]
        } catch { return wf }
      })
      workflowsRef.current = merged
      setWorkflows(merged)
    }
    // Folders are secondary (sidebar-only) — a failure there still degrades quietly.
    setFolders(folderResult.status === 'fulfilled' ? unwrapList<WorkflowFolder>(folderResult.value).rows : [])
    setLoading(false)
  }, [])

  // Archived view asks the backend for soft-deleted rows too (C-27-workflow);
  // a showArchived flip or retryLoad's fetchTick bump re-runs this.
  useEffect(() => { loadList(showArchived) }, [showArchived, fetchTick, loadList])

  // Manual retry — bumps the tick so the load effect above re-runs.
  const retryLoad = () => setFetchTick(v => v + 1)

  // Open the editor; a normal edit clears any lingering 409 run focus.
  const openEditor = (wf: Workflow, runId: string | number | null = null) => {
    setNotFoundId(null)
    setFocusRunId(runId)
    setEditingWorkflow(wf)
  }

  // WF-EDITOR-DEEPLINK-1: open by id alone (F5/back/forward/new-tab landing on
  // `#aiagents?open=<id>`, or a cross-page EntityLink) — resolves against the
  // already-loaded list; while the list is still loading, remember the target
  // and resolve it in the effect below instead of guessing "not found" too soon.
  const openEditorById = (id: string | number) => {
    const wf = workflows.find(w => String(w.id) === String(id))
    if (wf) { openEditor(wf); return }
    if (loading) { setPendingOpenId(String(id)); return }
    setNotFoundId(String(id)) // list is loaded and the id truly doesn't exist
  }

  // Resolves a pending deep-link id once the list finishes loading (mount-time
  // deep link raced the fetch) — found → open it; still missing → honest 404.
  useEffect(() => {
    if (pendingOpenId == null || loading) return
    const wf = workflows.find(w => String(w.id) === pendingOpenId)
    setPendingOpenId(null)
    if (wf) openEditor(wf)
    else setNotFoundId(pendingOpenId)
  }, [loading, pendingOpenId, workflows])

  // Closes the canvas editor (or dismisses the not-found state) and clears the
  // 409 run focus with it; refetches the list (existing fetchTick) so the
  // last-run/updated columns show what just ran inside the builder (LIST-FRESH-1,
  // Danny 24-07: the sync completed but the list did not show it.
  const closeEditor = () => {
    setEditingWorkflow(null)
    setNotFoundId(null)
    setFocusRunId(null)
    setFetchTick(v => v + 1)
  }

  // User pressed "run" on a workflow: fires the run, and on a 409 (already running)
  // opens the builder focused on that live run instead of just failing.
  // N007-POINT3-FIX-1 verifier fix: returns `true` only on an actual successful
  // run so runWithDoneFlash's "just ran" flash never claims a FAILED/refused run
  // succeeded; `false` on every catch branch (409 included — nothing ran).
  const handleRun = async (id?: string | number): Promise<boolean> => {
    try {
      // 409 (already running) is handled below with its own toast + builder focus.
      // K-3: this is a workflow-EXECUTION call — route it through the
      // configurable engine base URL, same as every other run/cancel/logs call.
      // One Idempotency-Key per click so a double "Run" never starts two runs.
      await api.post(`/workflows/${id}/run`, undefined, withIdempotencyKey({ quietStatuses: [409], baseURL: resolveWorkflowBaseURL() }))
      // Success feedback + refetch, mirroring archive/restore below — otherwise the
      // last-run stamp stays stale until the user reloads the page. handleRun only
      // resolves once this refetch has LANDED (N007-POINT3-FIX-1), so the caller's
      // "running" state covers the whole window, not just the POST. `silent: true`
      // keeps the list visible (WorkflowsListPanel swaps to a spinner on `loading`,
      // which would unmount every row's running/justRan state mid-flight).
      notify('success', t('page.runStarted'))
      const timeBefore = workflowsRef.current.find(w => w.id === id)?.last_run?.time
      await loadList(showArchived, { silent: true })
      // LIVE-DATA-1: the run is still queued here, so keep reading silently until it lands, then refresh dependants.
      void pollWithBackoff(
        RUN_LANDED_POLL_DELAYS_MS,
        async () => { await loadList(showArchived, { silent: true }); return runLanded(workflowsRef.current.find(w => w.id === id), timeBefore) },
        () => aliveRef.current,
      ).then(() => {
        void queryClient.invalidateQueries({ queryKey: ['workflow-runs'] })
        void queryClient.invalidateQueries({ queryKey: REPORT_LIST_KEY })
      })
      return true
    } catch (err) {
      const e = err as { response?: { status?: number; data?: { run_id?: string | number } } }
      // RUN-CONTROL-1 single-flight 409: this workflow already has a live run —
      // say so (i18n) and open the builder pointed at that run (stop lives there).
      // SYSWF-LOCK-FE-1: a locked system workflow answers 409 too, but as a refusal
      // (code system_workflow_locked): translated toast, never the builder on a run.
      if (e.response?.status === 409 && apiErrorCode(err) !== SYSTEM_WORKFLOW_LOCKED) {
        notify('info', t('runControl.alreadyRunning'))
        const wf = workflows.find(w => w.id === id)
        if (wf) openEditor(wf, e.response.data?.run_id ?? null)
        return false
      }
      // AIK-05: the backend's own reason (a coded refusal in the UI language), never one anonymous red toast.
      notifyApiError(err, t, t('common:actionFailed'))
      return false
    }
  }

  // S1 Lane C (KOIOS-ADVIES-OVERAL-1, CONTRACT-CHANGELOG 2026-09-04): starts a
  // workflow's own filtered entry step over its WHOLE matching set in one
  // server-side pass (POST /workflows/{id}/run-bulk). Above the tenant's
  // koios_advice.bulk_confirm_threshold the backend answers 409 {count,
  // matched_records, threshold} — reuses this hook's OWN confirm dialog (already
  // wired for archive here and deleteFolder in useWorkflowFolderActions) rather than a raw window.confirm, then
  // re-posts with {confirm:true}. RUN-BULK-1: no toolbar button calls this yet —
  // none of the existing manual-run buttons (WorkflowCard/WorkflowListRow) are
  // schedule-type-specific, so wiring one in would be inventing a new affordance;
  // exposed here, tested, ready for a future call site.
  //
  // REPAIR M1: WorkflowController::runBulk() throws TWO different 409 shapes —
  // the threshold body above, and WorkflowAlreadyRunningException's
  // {message, run_id} single-flight conflict (identical to handleRun's own 409,
  // 20 lines up). Treating every 409 as "threshold" showed "0 records (drempel
  // 0)" for an already-running workflow and re-POSTed forever. Discriminate on
  // `run_id` (single-flight) vs `threshold` (real confirm) and reuse handleRun's
  // exact already-running feedback (toast + open the builder on that run).
  const handleRunBulk = async (id: string | number, opts?: { confirm?: boolean }) => {
    try {
      const body = opts?.confirm ? { confirm: true } : undefined
      // One Idempotency-Key per click so a double bulk-run never fires the sweep twice.
      const res = await api.post(`/workflows/${id}/run-bulk`, body, withIdempotencyKey({ quietStatuses: [409], baseURL: resolveWorkflowBaseURL() }))
      const count = (res.data?.count ?? 0) as number
      notify('success', t('page.runBulkStarted', { count }))
    } catch (err) {
      const e = err as { response?: { status?: number; data?: {
        count?: number; matched_records?: number; threshold?: number; run_id?: string | number
      } } }
      // SYSWF-LOCK-FE-1: the locked-system-workflow 409 is a refusal, never the threshold confirm.
      if (e.response?.status === 409 && apiErrorCode(err) !== SYSTEM_WORKFLOW_LOCKED) {
        const d = e.response.data ?? {}
        // Single-flight conflict FIRST — its body carries `run_id`, never `threshold`.
        if (d.run_id != null) {
          notify('info', t('runControl.alreadyRunning'))
          const wf = workflows.find(w => w.id === id)
          if (wf) openEditor(wf, d.run_id)
          return
        }
        confirm(t('runBulk.confirm', { count: d.count ?? 0, threshold: d.threshold ?? 0 }), () => handleRunBulk(id, { confirm: true }))
        return
      }
      // §10: never a raw axios/network string — the same helper handleSave here and deleteFolder in useWorkflowFolderActions use.
      notifyApiError(err, t, t('common:actionFailed'))
    }
  }

  // Active/draft toggle (list-row switch) — same semantics as the editor's status
  // button (active <-> inactive); optimistic, rolled back on failure (mirrors moveToFolder in useWorkflowFolderActions).
  // AIK-02: a PARTIAL PUT — WorkflowController::update guards every field with
  // $request->has(), so name/trigger/steps stay untouched; the old full payload was
  // rebuilt from the list row and re-tagged the trigger on every flip.
  const handleToggleStatus = (wf: Workflow) => {
    const nextStatus = wf.status === 'active' ? 'inactive' : 'active'
    setWorkflows(prev => prev.map(w => w.id === wf.id ? { ...w, status: nextStatus } : w))
    api.put(`/workflows/${wf.id}`, { status: nextStatus, active: nextStatus === 'active' }).catch((err: unknown) => {
      setWorkflows(prev => prev.map(w => w.id === wf.id ? { ...w, status: wf.status } : w))
      notifyApiError(err, t, t('common:actionFailed'), { canFix: auth?.isSuperAdmin?.() === true })
    })
  }

  // User saved the canvas editor's graph: creates or updates the workflow. The
  // backend persists the full graph losslessly (steps[].id/position/connections —
  // C-27 landed; measured live by the workflow-editor smoke flow 28-08); the
  // localStorage copy below is only a belt-and-braces cache, no longer the truth.
  // RUN-SAVES-FIRST-1: resolves false when nothing was saved (no steps, or the
  // server refused) so the editor's save-then-run never runs a stale graph.
  const handleSave = async (updated: Workflow, closeAfter = true): Promise<boolean> => {
    if (!updated.steps || updated.steps.length === 0) {
      notify('info', t('page.addModuleAlert'))
      return false
    }
    // SYSWF-HIDE-FE-1: a system workflow saves name + folder only; the row takes those two fields, the graph cache stays untouched.
    if (updated.is_system === true) return saveSystemWorkflow(updated, closeAfter, { put: body => api.put(`/workflows/${updated.id}`, body), applyRow: body => setWorkflows(prev => prev.map(w => w.id === updated.id ? { ...w, ...body } : w)), close: () => setEditingWorkflow(null), fail: err => notifyError(t('page.saveFailed', { msg: apiErrorMessage(err, t, t('common:actionFailed')) })) })
    const isNew = !updated.id || !workflows.some(w => w.id === updated.id)
    const payload = { ...denormalizeWorkflow(updated), folder_id: updated.folder_id ?? null }
    try {
      const res = isNew
        ? await api.post('/workflows', payload)
        : await api.put(`/workflows/${updated.id}`, payload)
      // The backend is the source of truth (C-27 landed — it persists
      // steps[].id/position/connections losslessly, measured live by the
      // workflow-editor smoke flow with a real edge + cleared cache); the
      // localStorage copy is belt-and-braces for offline Cmd+R only.
      const serverData = normalizeWorkflow(unwrap<RawWorkflow>(res))
      const savedWorkflow = { ...updated, id: serverData.id ?? updated.id }
      localStorage.setItem(`wf_graph_${savedWorkflow.id}`, JSON.stringify(savedWorkflow.steps))
      setWorkflows(prev => isNew ? [...prev, savedWorkflow] : prev.map(w => w.id === savedWorkflow.id ? savedWorkflow : w))
      if (closeAfter) {
        setEditingWorkflow(null)
      } else if (isNew) {
        // Only patch the id — don't replace the whole object so the canvas isn't disrupted
        setEditingWorkflow(prev => prev ? { ...prev, id: savedWorkflow.id } : prev)
      }
      // else: editor keeps its own state; no prop change needed
      return true
    } catch (err) {
      // WF-R2 saves validate the graph server-side (loop / disconnected step): surface
      // the SPECIFIC 422 detail via the shared extractApiError helper — never a raw
      // axios/network string in the user-facing message (§10). INTERVIEW-FLAG-1: the
      // BE's fixed-key 422 (is_interview without an agent step) is translated to its
      // own i18n key instead of showing the raw backend message.
      const rawMsg = apiErrorMessage(err, t, t('common:actionFailed'))
      const msg = rawMsg === 'workflow.interview_requires_agent_step'
        ? t('editor.interviewRequiresAgentStep')
        : rawMsg
      notifyError(t('page.saveFailed', { msg }))
      return false
    }
  }

  // Archive (soft-delete) a workflow — DELETE = archive here, never a hard delete
  // (TRASH-OVERAL-1b). Warns that any open run of this workflow closes loudly
  // (workflows:reap-stale), then refetches so the archived view picks it up.
  const handleArchive = (wf: Workflow) => {
    if (!canManageFolders) return
    confirm(t('page.archiveConfirm', { name: displayNameOf(wf.name, wf.template_key) ?? '' }), async () => {
      try {
        await api.delete(`/workflows/${wf.id}`)
        notify('success', t('page.archiveSuccess'))
        setFetchTick(v => v + 1)
      } catch (err) {
        // SYSWF-LOCK-FE-1: the server's coded reason (a locked system workflow) instead of a blind "failed".
        notifyApiError(err, t, t('common:actionFailed'))
      }
    }, { danger: true })
  }

  // Restore an archived workflow (settings.update-gated, mirrors deleteFolder's guard in useWorkflowFolderActions).
  const handleRestore = async (wf: Workflow) => {
    if (!canManageFolders) return
    try {
      // One Idempotency-Key per click so a double "Restore" never fires twice.
      await api.post(`/workflows/${wf.id}/restore`, undefined, withIdempotencyKey())
      notify('success', t('page.restoreSuccess'))
      setFetchTick(v => v + 1)
    } catch (err) {
      notifyApiError(err, t, t('common:actionFailed'))
    }
  }

  return {
    workflows, folders, loading, error, canManageFolders,
    editingWorkflow, focusRunId, notFoundId,
    ...folderActions,
    retryLoad, openEditor, openEditorById, closeEditor,
    handleRun, handleRunBulk, handleToggleStatus, handleSave,
    handleArchive, handleRestore,
    dialog,
  }
}
