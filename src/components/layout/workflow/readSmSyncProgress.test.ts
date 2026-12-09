/**
 * readSmSyncProgress.test — the page-progress reader accepts only the contract shape with a
 * positive total, clamps done to total, and ignores every other output (SM-SYNC-PAGES-1).
 */
import { describe, it, expect } from 'vitest'
import { readSmSyncProgress } from './readSmSyncProgress'

describe('readSmSyncProgress', () => {
  it('reads pages_done / pages_total / chunk from output.sm_sync.progress', () => {
    expect(readSmSyncProgress({ sm_sync: { synced: 120, progress: { pages_done: 3, pages_total: 37, chunk: 1 } } }))
      .toEqual({ pages_done: 3, pages_total: 37, chunk: 1 })
  })

  it('clamps done to total and reads a missing chunk as null', () => {
    expect(readSmSyncProgress({ sm_sync: { progress: { pages_done: 40, pages_total: 37 } } }))
      .toEqual({ pages_done: 37, pages_total: 37, chunk: null })
  })

  it('returns null without a positive page total or for any other output shape', () => {
    expect(readSmSyncProgress({ sm_sync: { progress: { pages_done: 0, pages_total: 0 } } })).toBeNull()
    expect(readSmSyncProgress({ sm_sync: { synced: 12 } })).toBeNull()
    expect(readSmSyncProgress({ whatsapp_fanout: { total: 4 } })).toBeNull()
    expect(readSmSyncProgress([{ sm_sync: { progress: { pages_done: 1, pages_total: 2 } } }])).toBeNull()
    expect(readSmSyncProgress(null)).toBeNull()
    expect(readSmSyncProgress('sm_sync')).toBeNull()
  })
})
