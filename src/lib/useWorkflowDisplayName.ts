/**
 * useWorkflowDisplayName (WORKFLOW-DISPLAY-NAME-HELPER-FE-1) - the ONE way a surface shows a workflow's name. A seeded
 * template name renders in the user language: through the row's template_key where the payload carries one (WorkflowResource,
 * RunPresenter runs, the queue buckets, the dashboard feed, the WhatsApp queue, the relation rows), else through the stored
 * name itself in any seed language (messages, webhook request rows, the lineage chain, the usage rows). A tenant's own name
 * stays as typed (the rename guard of workflowSeedNames), and an empty name yields undefined so every caller picks its own
 * fallback (an id, a dash, a translated placeholder). Replaced nineteen hand-written seedLabel('workflowNames', …) calls.
 */
import { useCallback } from 'react'
import { useSeedLabel } from './useSeedLabel'

// Stable callback: (stored name, template key) -> the display name, or undefined for an empty name.
export function useWorkflowDisplayName() {
  const seedLabel = useSeedLabel()
  return useCallback(
    (name: string | null | undefined, templateKey?: string | null): string | undefined =>
      (typeof name === 'string' && name !== '' ? seedLabel('workflowNames', { value: templateKey ?? null, label: name }) : undefined),
    [seedLabel],
  )
}
