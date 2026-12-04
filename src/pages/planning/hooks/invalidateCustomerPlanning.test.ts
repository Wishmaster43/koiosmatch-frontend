import { describe, it, expect } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { invalidateCustomerPlanning } from './usePlanningShifts'

describe('invalidateCustomerPlanning (LIVE-DATA-1)', () => {
  it('marks the customer open-shifts and planning-summary queries stale, nothing else', () => {
    const qc = new QueryClient()
    qc.setQueryData(['customers', 'c1', 'open-shifts'], [])
    qc.setQueryData(['customers', 'c1', 'planning-summary', {}], {})
    qc.setQueryData(['customers', 'c1', 'vacancies'], [])
    invalidateCustomerPlanning(qc)
    expect(qc.getQueryState(['customers', 'c1', 'open-shifts'])?.isInvalidated).toBe(true)
    expect(qc.getQueryState(['customers', 'c1', 'planning-summary', {}])?.isInvalidated).toBe(true)
    expect(qc.getQueryState(['customers', 'c1', 'vacancies'])?.isInvalidated).toBe(false)
  })
})
