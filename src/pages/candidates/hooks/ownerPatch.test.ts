import { describe, it, expect } from 'vitest'
import { ownerPatchFor } from './ownerPatch'

describe('ownerPatchFor', () => {
  it('returns the four keys the owner column reads', () => {
    expect(ownerPatchFor({ id: 'u2', name: 'Sara Jansen', avatar_color: 'var(--color-info)' }))
      .toEqual({ ownerId: 'u2', owner: 'Sara Jansen', ownerInitials: 'SJ', ownerColor: 'var(--color-info)' })
  })

  it('falls back to a null colour', () => {
    expect(ownerPatchFor({ id: 1, name: 'Sara Jansen' }).ownerColor).toBeNull()
  })
})
