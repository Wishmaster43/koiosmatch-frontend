/** backofficeLinkOf: resolves one system's entry and maps open_claim (HF-CLAIM-RELEASE-1) to openClaim, false unless exactly true. */
import { describe, it, expect } from 'vitest'
import { backofficeLinkOf } from './backofficeLink'

describe('backofficeLinkOf', () => {
  it('returns null when the system never appears', () => {
    expect(backofficeLinkOf([{ system: 'shiftmanager', status: 'linked' }], 'helloflex')).toBeNull()
    expect(backofficeLinkOf(undefined, 'helloflex')).toBeNull()
  })

  it('maps the raw row to the flat shape, open_claim included', () => {
    expect(backofficeLinkOf([{ system: 'helloflex', status: 'pending', external_id: null, last_error: null, last_synced_at: null,
      linked_at: '2026-12-01T10:00:00Z', linked_by: { id: 7, name: 'Someone' }, open_claim: true }], 'helloflex')).toEqual({
      status: 'pending', externalId: null, lastError: null, lastSyncedAt: null,
      linkedAt: '2026-12-01T10:00:00Z', linkedBy: { id: 7, name: 'Someone' }, openClaim: true,
    })
  })

  it('reads openClaim as false when the flag is absent or not exactly true', () => {
    expect(backofficeLinkOf([{ system: 'helloflex', status: 'pending' }], 'helloflex')?.openClaim).toBe(false)
    expect(backofficeLinkOf([{ system: 'helloflex', status: 'linked', external_id: 'HF-1', open_claim: false }], 'helloflex')?.openClaim).toBe(false)
  })
})
