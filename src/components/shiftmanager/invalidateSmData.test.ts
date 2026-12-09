/** invalidateSmData — every Shiftmanager-fed key prefix is invalidated (REQUEST-ASSERT-1 style). */
import { describe, it, expect, vi } from 'vitest'
import type { QueryClient } from '@tanstack/react-query'
import { invalidateSmData } from './invalidateSmData'

describe('invalidateSmData', () => {
  it('calls invalidateQueries once per prefix', async () => {
    const invalidateQueries = vi.fn<(filters: unknown) => Promise<void>>(() => Promise.resolve())
    await invalidateSmData({ invalidateQueries } as unknown as QueryClient)
    const keys = invalidateQueries.mock.calls.map(c => (c[0] as unknown as { queryKey: string[] }).queryKey)
    for (const k of [['dashboard'], ['sm_reports'], ['sm_candidates'], ['sm_shift_analysis'], ['sm_contacts'],
      ['sm_locations'], ['sm_departments'], ['sm_customers'], ['sm_orders'],
      ['workflow-runs', 'dash'], ['whatsapp', 'messages', 'dash']]) {
      expect(keys).toContainEqual(k)
    }
    expect(keys).toHaveLength(11)
  })
})
