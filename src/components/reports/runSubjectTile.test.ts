/** runSubjectTile — RUN-COUNT-LABEL-1: the run tile's count is named after the START step's entity. */
import { describe, it, expect } from 'vitest'
import { runSubjectOf, runSubjectCount, runSubjectTile } from './runSubjectTile'

const t = (k: string) => k

describe('runSubjectTile (RUN-COUNT-LABEL-1)', () => {
  it('labels the count after the START step module: shifts for sm_shifts, candidates for the candidate family, records otherwise', () => {
    expect(runSubjectOf([{ step_id: 'a', step_order: 2, module_type: 'notification' }, { step_id: 'b', step_order: 1, module_type: 'sm_shifts' }])).toBe('shifts')
    expect(runSubjectOf([{ module_type: 'candidate_filter' }])).toBe('candidates')
    expect(runSubjectOf([{ module_type: 'sm_customers' }])).toBe('customers')
    expect(runSubjectOf([{ module_type: 'webhook' }])).toBe('records')
    expect(runSubjectOf([])).toBe('records')
  })

  it('a shifts sync shows the sm_sync shift total from the start step output, else the processed count', () => {
    const steps = [{ module_type: 'sm_shifts', output: { sm_sync: { orders: 1194, shifts: 2310 } } }]
    expect(runSubjectCount({ candidates_count: 100 }, steps, 'shifts')).toBe(2310)
    expect(runSubjectCount({ candidates_count: 100 }, [{ module_type: 'sm_shifts' }], 'shifts')).toBe(100)
    expect(runSubjectCount({}, [], 'records')).toBe('—')
  })

  it('returns the static locale key, the value and an icon per subject', () => {
    const tile = runSubjectTile({ candidates_count: 7 }, [{ module_type: 'sm_customers' }], t)
    expect(tile.label).toBe('runs.drawer.customers')
    expect(tile.value).toBe(7)
    expect(tile.Icon).toBeDefined()
  })
})
