/**
 * readSmSyncProgress — reads the Shiftmanager pager's page progress out of a step's output
 * (SM-SYNC-PAGES-1: `output.sm_sync.progress = { pages_done, pages_total, chunk }`, the BE
 * contract line of 09-12; keys verified against the landed BE code). Pure, so ConfigPanel
 * stays a thin pass-through and the shape check has its own test. Returns null unless a
 * positive page total is present: a badge never reads "0 of 0 pages".
 */

// The page-progress shape the backend embeds under `output.sm_sync.progress`.
export interface SmSyncProgress { pages_done: number; pages_total: number; chunk?: number | null }

// Narrows unknown step output to the page progress, or null when the step is not a paged Shiftmanager sync.
export function readSmSyncProgress(output: unknown): SmSyncProgress | null {
  if (!output || typeof output !== 'object' || Array.isArray(output)) return null
  const smSync = (output as { sm_sync?: unknown }).sm_sync
  if (!smSync || typeof smSync !== 'object') return null
  const raw = (smSync as { progress?: unknown }).progress
  if (!raw || typeof raw !== 'object') return null
  const { pages_done, pages_total, chunk } = raw as { pages_done?: unknown; pages_total?: unknown; chunk?: unknown }
  if (typeof pages_total !== 'number' || !(pages_total > 0)) return null
  const done = typeof pages_done === 'number' && pages_done >= 0 ? Math.min(pages_done, pages_total) : 0
  return { pages_done: done, pages_total, chunk: typeof chunk === 'number' ? chunk : null }
}
