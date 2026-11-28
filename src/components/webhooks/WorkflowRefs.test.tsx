/**
 * WorkflowRefs, WORKFLOW-NAME-RAW-SCREENS-FE-1: a webhook request's workflow chip shows a seeded workflow name in the user
 * language (the row carries no template_key: the name itself resolves); a tenant-named workflow stays as typed.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import i18n from '@/i18n'
import WorkflowRefs from './WorkflowRefs'

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({}) }))
vi.mock('@/lib/access', () => ({ canAccessPage: () => true }))

describe('WorkflowRefs · seeded workflow names', () => {
  it('translates an English-stored seed name and keeps a tenant name raw', () => {
    render(<WorkflowRefs ids={['wf-1', 'wf-2']} workflows={[{ id: 'wf-1', name: 'Vacancy leads count' }, { id: 'wf-2', name: 'Onze eigen flow' }]} />)
    expect(screen.getByText(i18n.t('common:lookupSeeds.workflowNames.vacancyLeadsCount'))).toBeInTheDocument()
    expect(screen.queryByText('Vacancy leads count')).not.toBeInTheDocument()
    expect(screen.getByText('Onze eigen flow')).toBeInTheDocument()
  })
})
