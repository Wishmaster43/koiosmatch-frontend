import { describe, it, expect } from 'vitest'
import { groupRefsByOwnType, groupSearchResults } from './koiosSearchResultsGrouping'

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

describe('groupSearchResults · customer sites (X-33 gap B sibling, 11-12)', () => {
  // The locations bucket and its customer_location refs form one group.
  it('puts customer_location refs under the locations bucket', () => {
    const out = groupSearchResults({ result: { locations: { count: 1 } } }, [ref('customer_location', 'lo1')])
    expect(out.groups).toEqual([{ entity: 'customer_location', refs: [ref('customer_location', 'lo1')], count: 1, more: false }])
  })

  // A stored answer from before 11-12 typed its sites `location`: they join the bucket's group, never a second one.
  it('groups the legacy location refs of a stored answer with the locations bucket', () => {
    const out = groupSearchResults({ result: { locations: { count: 1 } } }, [ref('location', 'lo1')])
    expect(out.groups).toEqual([{ entity: 'customer_location', refs: [ref('location', 'lo1')], count: 1, more: false }])
  })

  // Outside a locations bucket a `location` ref keeps its own type (the BE's bureau branch).
  it('leaves a location ref without a locations bucket on its own type', () => {
    const out = groupSearchResults({}, [ref('location', 'lo1')])
    expect(out.groups).toEqual([{ entity: 'location', refs: [ref('location', 'lo1')], count: 1, more: false }])
  })
})
