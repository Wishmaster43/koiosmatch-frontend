/**
 * assistActionsExecuteApi — run or park the action items a rich-text Koios
 * assist call suggested, through the KoiosActionBridge (each executed item =
 * one workflow run, fully logged). Promoted out of the note domain
 * (CMFE-KOIOS-CONSISTENCY-1, Danny 09-08 "actiepunten... ontbreekt" on the
 * shared bar) so every rich-text field gets the SAME execute wizard, not a
 * note-only copy (§11 one source) — notes/noteActionsExecuteApi.ts is gone,
 * NoteAssistSection now calls straight into this file.
 *
 * CONTRACT (verified live against KoiosActionExecuteController + the running
 * API, 2026-08-07 — supersedes the earlier batch-level `confirmed` flag from
 * the original K0 briefing):
 * - Confirmation is PER ITEM: `items[].confirmed`, never a request-level flag
 *   over the whole batch. Re-send only the item(s) being confirmed.
 * - Response status per item: `executed | pending | wizard_required |
 *   forbidden | unsupported`. Wizard mode returns every non-confirmed item as
 *   `pending`; Auto mode runs everything directly except whatsapp/email
 *   (stay `pending` unless the user's `auto_messages` opt-in is on).
 *   `wizard_required` is reserved for the application_* selection-decision
 *   types (K3, a different surface) — never reachable from a plain field's
 *   task/whatsapp/email/appointment/notification items, but handled here
 *   defensively (identically to `pending`) for forward compatibility.
 * - A 403 from the rights matrix becomes a per-item `forbidden` — one blocked
 *   item never sinks the whole batch. `unsupported` is documented by CMBE but
 *   NOT currently reachable per item: an item type outside the closed
 *   vocabulary fails the WHOLE request with a 422 instead (contract finding,
 *   already reported). Still rendered honestly if it ever appears.
 * - `run_id`/`template_key` are present only once `status === 'executed'`.
 * - CMBE 5961c673 (verified live 2026-08-07): every non-`executed` item also
 *   carries a `reason` string (`pending`/`wizard_required`/`forbidden`) — e.g.
 *   "Wacht op jouw bevestiging." or the rights-matrix exception message.
 *   These are plain server strings (not run through the tenant's i18n locale),
 *   shown as-is by the caller; the FE's own static per-type fallback covers
 *   only the case where `reason` is absent.
 * - `source` links the batch to where the items came from — TODAY the backend
 *   only recognises `note_id` (an existing note being edited); a field with no
 *   such linkage (a task/match description, or a new/unsaved note) sends `{}`.
 * - The request body also accepts `items[].message` (whatsapp/email draft
 *   text) and `items[].start` (appointment date-time) — both verified live to
 *   round-trip through `execute` unrejected; `toExecuteItem` forwards them
 *   from the assist-suggested item so a confirm never drops the AI's draft.
 */
import api from '@/lib/api'
import type { RichTextAssistActionItem, RichTextAssistActionType } from './richTextAssistApi'
import type { RunRow } from '@/types/reports'
import type { ActionBudget } from '@/types/actionBudget'
import type { Id } from '@/types/common'
// K-3: /workflow-runs is a workflow-EXECUTION endpoint — route it through the
// configurable engine base URL, same as every other run/cancel/logs call.
import { resolveWorkflowBaseURL } from '@/lib/workflowApi'

// K-153: a synchronously failed run reports 'failed' + reason — never a green
// 'executed' over a broken run. 'budget_exceeded' added PRIJSMODEL-C 30-08:
// the tenant's workflow-run staffel is full — never a retry, the reason +
// budget line render instead (see AssistActionItemCard). CLAIM-1 (03-10) adds
// 'executing' (another request already claimed this item's run) and
// 'declined' (a duplicate application_propose inside the server's 10-minute
// window) — neither is a retry target on its own confirm path.
export type ExecuteItemStatus = 'executed' | 'failed' | 'pending' | 'wizard_required' | 'forbidden' | 'unsupported' | 'budget_exceeded' | 'executing' | 'declined'

// One item sent to the execute endpoint — the assist-suggested item shape
// plus the per-item confirm flag (omit/false = preview, true = run it now).
export interface ExecuteRequestItem {
  title: string
  // K-159 (task items): who the task is for (omitted = the requester) and an
  // optional entity link from the full task-link vocabulary — all executed
  // verbatim by the bridge.
  assignee_user_id?: string
  link_type?: string
  link_id?: string
  // Y-002 contract: items.*.cv_document_id = a scan-clean proposal_cv document of THAT application, and the
  // bridge validates items.*.application_id for an application_propose item BEFORE it reads the CV
  // (KoiosActionBridge.php:419); contact_id (:835) has no FE source yet (asked CMBE 06-11).
  cv_document_id?: string
  application_id?: string
  type: RichTextAssistActionType
  due_date: string | null
  note_excerpt: string | null
  // Always sent explicitly (null when the item carries none), mirroring the
  // due_date/note_excerpt convention — never omitted for a "maybe" shape.
  message: string | null
  start: string | null
  confirmed?: boolean
  // CLAIM-1 (03-10): re-send a 'declined' application_propose item anyway —
  // only meaningful together with confirmed:true, the server's own force path.
  force?: boolean
}

export interface ExecuteResultItem {
  title: string
  type: RichTextAssistActionType
  status: ExecuteItemStatus
  // K-157: the record the sync run actually created — the ONLY linkable id
  // (run_id opens nothing in a drawer). Null for whatsapp/email/notification.
  created?: { type: 'appointment' | 'task' | 'calllist'; id: string } | null
  run_id?: string
  template_key?: string
  // Present on every non-'executed' status (pending/wizard_required/forbidden);
  // a raw server string, shown as-is — see the CONTRACT note above. On 'declined'
  // it carries the refusal slug (REFUSAL-CONVENTION-1), which AssistDeclinedFace
  // translates through the shared table (KOIOS-DECLINE-ENVELOPE-LOCALE-1).
  reason?: string
  // PRIJSMODEL-C 30-08: present only on status === 'budget_exceeded' — the
  // staffel stand (state/allowance/used/remaining/unit/upgrade_hint), no price.
  budget?: ActionBudget
  // CLAIM-1 (03-10): present only on status === 'declined' — the machine code
  // to branch on instead of parsing the human `reason`, plus the existing
  // proposal this duplicate collided with (null when the server has none).
  // KOIOS-DEDUPE-1 widens the code vocabulary to `duplicate_<entity>[_archived]`
  // for every create/schedule tool — hand-typed as `string` since the spec
  // carries no closed enum for it (contract, docs/contract/CONTRACT-CHANGELOG.md).
  code?: string | null
  proposal_id?: Id | null
  // KOIOS-DEDUPE-1: the existing record a duplicate decline collided with,
  // present only when the confirming user holds that record's view
  // permission (absent, never null, otherwise — hand-typed, no spec schema).
  ref?: { type: string; id: Id; archived?: boolean } | null
}

export interface ExecuteSource {
  // Present when composing over an EXISTING note (edit mode); omitted for a
  // new, unsaved note OR any non-note field — no linkage exists there yet.
  note_id?: string
  // NOTE-CONFIRM-HANG-2 (19-09, measured with CMBE): the wizard runs on the DRAFT note, so
  // without this the server had no subject and created the appointment with candidate_id
  // NULL (invisible on the dossier). Always the dossier's candidate; the server scopes it.
  candidate_id?: string
}

// Narrow a RichTextAssistActionItem down to exactly the fields the execute
// endpoint validates — never forward extra local UI state into the request
// body. message/start default to null (never undefined) so a pre-CMBE
// fixture that lacks them still produces the same explicit shape.
export function toExecuteItem(item: RichTextAssistActionItem, confirmed?: boolean, force?: boolean): ExecuteRequestItem {
  return {
    title: item.title, type: item.type, due_date: item.due_date, note_excerpt: item.note_excerpt,
    message: item.message ?? null, start: item.start ?? null, confirmed,
    // CLAIM-1: only sent when true — a plain confirm never carries a stray force:false.
    ...(force ? { force: true } : null),
    // K-159: only when set — an omitted assignee falls back to the requester
    // server-side, and an absent link simply links nothing.
    ...(item.assignee_user_id ? { assignee_user_id: item.assignee_user_id } : null),
    ...(item.link_type && item.link_id ? { link_type: item.link_type, link_id: item.link_id } : null),
    // Y-002: a proposal item names its application for the bridge's own check, and the CV only when chosen
    // (the server's decline is the honest state without it).
    ...(item.type === 'application_propose' && item.link_type === 'application' && item.link_id ? { application_id: String(item.link_id) } : null),
    ...(item.cv_document_id ? { cv_document_id: item.cv_document_id } : null),
    // NOTE-ACTION-ITEMS-1: with the persisted row id (plus source.note_id) the
    // server stamps status/created onto the stored item — IDOR-safe pair.
    ...((item as { noteActionItemId?: string }).noteActionItemId
      ? { note_action_item_id: (item as { noteActionItemId?: string }).noteActionItemId } : null),
  }
}

/**
 * POST /ai/koios/notes/actions/execute — run/park a batch of action items.
 * Called explicitly by the "Uitvoeren" button (preview, no items confirmed)
 * and again per item on its own "Bevestigen" click (confirmed:true) — never
 * automatically (§0 no fake affordances: nothing executes without a click).
 */
export async function executeRichTextActions(
  items: ExecuteRequestItem[],
  source: ExecuteSource = {},
  signal?: AbortSignal,
): Promise<ExecuteResultItem[]> {
  const res = await api.post<{ items: ExecuteResultItem[] }>(
    '/ai/koios/notes/actions/execute',
    { items, source },
    { signal },
  )
  return res.data.items ?? []
}

/**
 * GET /workflow-runs/{id} — the single-run read (verified live) used to open
 * the shared RunDetailDrawer for an executed item's `run_id`; the execute
 * response carries only the id, not the full run row the drawer needs.
 */
export async function fetchWorkflowRun(runId: string, signal?: AbortSignal): Promise<RunRow> {
  const res = await api.get<RunRow>(`/workflow-runs/${runId}`, { signal, baseURL: resolveWorkflowBaseURL() })
  return res.data
}
