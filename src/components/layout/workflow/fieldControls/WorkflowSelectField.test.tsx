/**
 * WorkflowSelectField, WORKFLOW-NAME-RAW-SCREENS-FE-1: the workflow_call picker labels a seeded workflow in the user
 * language through the row's template_key (WorkflowResource carries it) and keeps a renamed workflow as typed. The lookup
 * harness is mocked (DYNAMIC-IMPORT-MOCK-1): it applies the field's own mapRow to a fixture.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import i18n from '@/i18n'
import { WorkflowSelectField } from './WorkflowSelectField'

const ROWS: Array<Record<string, unknown>> = [
  { id: 'wf-1', name: 'Vacancy leads count', template_key: 'vacancy_leads_recount' },
  { id: 'wf-2', name: 'Reactivation', template_key: 'vacancy_leads_recount' },
  { id: 'wf-3', name: 'Onze eigen flow', template_key: null },
]
vi.mock('./useLookupOptions', () => ({
  useLookupOptions: (_endpoint: string, mapRow: (row: Record<string, unknown>) => unknown) =>
    ({ opts: ROWS.map(mapRow).filter(Boolean), error: false, loading: false, retry: vi.fn() }),
}))

const SEED_NL = i18n.t('common:lookupSeeds.workflowNames.vacancyLeadsCount')

describe('WorkflowSelectField · seeded workflow names', () => {
  it('labels the selected seeded workflow in the user language and a renamed one as typed', () => {
    const { unmount } = render(<WorkflowSelectField value="wf-1" onChange={vi.fn()} fieldKey="workflow_id" />)
    expect(screen.getByText(SEED_NL)).toBeInTheDocument()
    expect(screen.queryByText('Vacancy leads count')).not.toBeInTheDocument()
    unmount()
    render(<WorkflowSelectField value="wf-2" onChange={vi.fn()} fieldKey="workflow_id" />)
    expect(screen.getByText('Reactivation')).toBeInTheDocument()
  })
})
