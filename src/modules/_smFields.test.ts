// Behaviour test for the shared Shiftmanager schema-field builders.
import { describe, it, expect } from 'vitest'
import { SM_CONNECTION_FIELD, smLimitField } from './_smFields'

describe('_smFields', () => {
  it('defines the connection_id lookup field with the planning-connections endpoint', () => {
    expect(SM_CONNECTION_FIELD).toEqual({
      key: 'connection_id',
      label: 'Shiftmanager account',
      type: 'lookup_select',
      endpoint: '/planning-connections',
    })
  })

  it('builds a limit field carrying the given default and matching placeholder', () => {
    expect(smLimitField(500)).toEqual({
      key: 'limit', label: 'Max. items', type: 'number', default: 500, placeholder: '500',
    })
    expect(smLimitField(10000)).toEqual({
      key: 'limit', label: 'Max. items', type: 'number', default: 10000, placeholder: '10000',
    })
  })

  // SM-LIMIT-EMPTY-1: without a default the field starts empty (nothing is seeded) and the hint says what empty means.
  it('builds a default-less limit field with the "empty = everything" hint and no placeholder', () => {
    expect(smLimitField()).toEqual({
      key: 'limit', label: 'Max. items', type: 'number', hint: 'Total over all pages. Empty = fetch everything.',
    })
  })
})
