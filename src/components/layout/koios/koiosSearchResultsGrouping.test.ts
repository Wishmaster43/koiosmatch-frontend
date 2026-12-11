import { describe, it, expect } from 'vitest'
import { groupRefsByOwnType } from './koiosSearchResultsGrouping'

const ref = (type: string, id: string) => ({ type, id, label: id })

describe('groupRefsByOwnType', () => {
  // Empty input yields no groups.
  it('returns [] for no refs', () => {
    expect(groupRefsByOwnType([])).toEqual([])
  })

  // Groups appear in the order their first ref appears.
  it('keeps first-seen order with counts', () => {
    const groups = groupRefsByOwnType([ref('task', 'a'), ref('candidate', 'b'), ref('task', 'c')])
    expect(groups.map(g => g.entity)).toEqual(['task', 'candidate'])
    expect(groups.map(g => g.count)).toEqual([2, 1])
  })

  // A plural type maps to its singular entity.
  it('maps a plural type to its entity', () => {
    expect(groupRefsByOwnType([ref('vacancies', 'v1')])[0].entity).toBe('vacancy')
  })
})
