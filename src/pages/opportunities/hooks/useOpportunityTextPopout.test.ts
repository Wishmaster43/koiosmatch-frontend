/**
 * patchOpportunityText — the popout save PATCHes the description and announces it
 * on the BroadcastChannel so the opener's row and drawer follow (LIVE-DATA-1).
 */
import { describe, it, expect, vi } from 'vitest'
import api from '@/lib/api'
import { patchOpportunityText, OPPORTUNITY_TEXT_CHANNEL } from './useOpportunityTextPopout'

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...actual, default: { get: vi.fn(), patch: vi.fn() } }
})
vi.mock('@/lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }))

describe('patchOpportunityText', () => {
  it('PATCHes { description } and broadcasts the saved text after the request resolves', async () => {
    vi.mocked(api.patch).mockResolvedValue({ data: {} })
    const received: unknown[] = []
    const listener = new BroadcastChannel(OPPORTUNITY_TEXT_CHANNEL)
    listener.onmessage = e => received.push(e.data)
    const ok = await patchOpportunityText('o1', '<p>Tekst</p>', ((k: string) => k) as never, vi.fn())
    expect(ok).toBe(true)
    expect(api.patch).toHaveBeenCalledWith('/opportunities/o1', { description: '<p>Tekst</p>' })
    await vi.waitFor(() => expect(received).toEqual([{ id: 'o1', description: '<p>Tekst</p>' }]))
    listener.close()
  })
})
