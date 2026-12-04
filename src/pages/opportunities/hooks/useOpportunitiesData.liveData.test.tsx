/**
 * useOpportunitiesData — LIVE-DATA-1 coverage (04-12), split out of useOpportunitiesData.test.tsx
 * (SIZE-TRIGGER-1: that file passed 400 lines with these cases): a title edit recomputes the
 * derived initials the avatar reads, and the popped-out description window's BroadcastChannel
 * announcement reaches the row without a reload. Same mock seam as the main suite.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useOpportunitiesData } from './useOpportunitiesData'
import { OPPORTUNITY_TEXT_CHANNEL } from './useOpportunityTextPopout'

vi.mock('@/lib/queries', () => ({ useUsers: () => ({ data: [] }) }))
vi.mock('@/lib/useOpportunityStages', () => ({ useOpportunityStages: vi.fn() }))
vi.mock('@/lib/useOpportunityLostReasons', () => ({ useOpportunityLostReasons: vi.fn() }))
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...actual, default: { get: vi.fn(), patch: vi.fn() } }
})
vi.mock('@/lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }))

import api from '@/lib/api'
import { useOpportunityStages } from '@/lib/useOpportunityStages'
import { useOpportunityLostReasons } from '@/lib/useOpportunityLostReasons'
const mockedGet = vi.mocked(api.get)
const mockedPatch = vi.mocked(api.patch)
const mockedStages = vi.mocked(useOpportunityStages)
const mockedLostReasons = vi.mocked(useOpportunityLostReasons)

// react-query needs a client in the tree; retry:false keeps failed-fetch tests fast.
function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
}

// Empty stage and lost-reason lookups: neither case here moves a stage.
beforeEach(() => {
  mockedStages.mockReturnValue({ stages: [], stageMeta: () => ({ value: '', label: '', color: '' }) })
  mockedLostReasons.mockReturnValue({ reasons: [], loading: false, invalidate: vi.fn() })
})
afterEach(() => vi.clearAllMocks())

// LIVE-DATA-1: derived keys follow an edit, and the popout save reaches row and drawer.
describe('useOpportunitiesData · LIVE-DATA-1', () => {
  it('recomputes initials from the new title on a title edit, PATCHing { title }', async () => {
    mockedGet.mockResolvedValue({ data: { data: [{ id: 'o1', title: 'Alpha Deal' }] } })
    mockedPatch.mockResolvedValue({ data: { data: {} } })
    const { result } = renderHook(() => useOpportunitiesData(), { wrapper })
    await waitFor(() => expect(result.current.rows).toHaveLength(1))
    act(() => { result.current.updateOpportunity('o1', { title: 'Zeta Project' }) })
    expect(mockedPatch).toHaveBeenCalledWith('/opportunities/o1', { title: 'Zeta Project' })
    await waitFor(() => expect(result.current.rows[0].title).toBe('Zeta Project'))
    expect(result.current.rows[0].initials).toBe('ZP')
  })

  it('patches the row description when the popout window announces a save', async () => {
    mockedGet.mockResolvedValue({ data: { data: [{ id: 'o1', title: 'Deal', description: null }] } })
    const { result } = renderHook(() => useOpportunitiesData(), { wrapper })
    await waitFor(() => expect(result.current.rows).toHaveLength(1))
    const sender = new BroadcastChannel(OPPORTUNITY_TEXT_CHANNEL)
    sender.postMessage({ id: 'o1', description: '<p>Nieuw</p>' })
    await waitFor(() => expect(result.current.rows[0].description).toBe('<p>Nieuw</p>'))
    sender.close()
  })
})
