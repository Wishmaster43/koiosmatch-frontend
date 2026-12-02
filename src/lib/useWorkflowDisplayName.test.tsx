/**
 * useWorkflowDisplayName (WORKFLOW-DISPLAY-NAME-HELPER-FE-1): the one display rule for a workflow name, pinned through the
 * real i18n instance: a seeded name renders in the UI language through the template key or the name itself, a renamed one
 * stays as typed, an empty one yields undefined so the caller picks its fallback.
 */
import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import i18n from '@/i18n'
import { useWorkflowDisplayName } from './useWorkflowDisplayName'

const SEED_NL = i18n.t('common:lookupSeeds.workflowNames.vacancyLeadsCount')
const hook = () => renderHook(() => useWorkflowDisplayName()).result.current

describe('useWorkflowDisplayName', () => {
  it('translates the Dutch and the English seed name through the template key, and the name alone without a key', () => {
    const displayNameOf = hook()
    expect(displayNameOf('Leads-telling vacatures', 'vacancy_leads_recount')).toBe(SEED_NL)
    expect(displayNameOf('Vacancy leads count', 'vacancy_leads_recount')).toBe(SEED_NL)
    expect(displayNameOf('Vacancy leads count')).toBe(SEED_NL)
    expect(displayNameOf('Vacancy leads count', null)).toBe(SEED_NL)
  })

  it('keeps a renamed workflow as typed, also when it borrows another template\'s English seed name under a known key', () => {
    const displayNameOf = hook()
    expect(displayNameOf('Onze eigen flow', null)).toBe('Onze eigen flow')
    expect(displayNameOf('Reactivation', 'vacancy_leads_recount')).toBe('Reactivation')
  })

  it('yields undefined for an empty, null or undefined name so the caller chooses its fallback', () => {
    const displayNameOf = hook()
    expect(displayNameOf('')).toBeUndefined()
    expect(displayNameOf(null, 'vacancy_leads_recount')).toBeUndefined()
    expect(displayNameOf(undefined)).toBeUndefined()
  })

  it('returns the same callback while the language does not change (stable identity for memo deps)', () => {
    const { result, rerender } = renderHook(() => useWorkflowDisplayName())
    const first = result.current
    rerender()
    expect(result.current).toBe(first)
  })
})
