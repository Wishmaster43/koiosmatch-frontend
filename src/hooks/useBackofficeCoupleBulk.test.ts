/**
 * useBackofficeCoupleBulk — the shared bulk "queue selection for backoffice
 * coupling" action (§13: asserts the real request, never only that a callback
 * fired). Covers the request shape, the plain/partial/unavailable/error outcomes,
 * and the CLAIM-1 `already_queued` third list, which must count into the summary
 * without ever reading as a failure (SHARED-UNIT-TEST-1).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useBackofficeCoupleBulk, COUPLE_POLL_DELAYS_MS } from './useBackofficeCoupleBulk'
import type { CoupleRow } from './useBackofficeCoupleBulk'
import { queryClient } from '@/lib/queryClient'
import { pollWithBackoff } from '@/lib/pollWithBackoff'
import type { TFunction } from 'i18next'

const mockPost = vi.fn()
vi.mock('@/lib/api', () => ({
  default: { post: (...args: unknown[]) => mockPost(...args) },
  isServiceUnavailable: (err: unknown) => (err as { response?: { status?: number } })?.response?.status === 503,
}))

// The poll loop is driven by hand: each test grabs the step/isAlive the hook handed over.
vi.mock('@/lib/pollWithBackoff', () => ({ pollWithBackoff: vi.fn().mockResolvedValue(false) }))

// List wiring every fixture shares: a ['candidates'] prefix whose cached pages hold CoupleRow[].
const LIST_PREFIX = ['candidates'] as const
const rowsOf = (cached: unknown): ReadonlyArray<CoupleRow> => (Array.isArray(cached) ? cached as CoupleRow[] : [])
const listArgs = { listKeyPrefix: LIST_PREFIX, rowsOf }

// A minimal translate stub that echoes the key with its interpolation params so
// assertions can read the exact values passed to i18n without a real i18next tree.
const t = ((key: string, params?: Record<string, unknown>) => `${key}:${JSON.stringify(params ?? {})}`) as unknown as TFunction

// Builds a default fixture by rendering the hook, so its effects and refs are real.
function buildFixture() {
  const notify = vi.fn()
  const setSelectedIds = vi.fn()
  const hook = renderHook(() => useBackofficeCoupleBulk({
    entity: 'candidates',
    selectedIds: new Set(['a', 'b']),
    setSelectedIds,
    notify,
    t,
    targetLabel: (target) => target,
    ...listArgs,
  }))
  return { notify, setSelectedIds, action: hook.result.current, unmount: hook.unmount }
}

beforeEach(() => { vi.clearAllMocks() })

describe('useBackofficeCoupleBulk · request shape', () => {
  it('POSTs /sync/{entity}/bulk with the selected ids and system, and clears the selection immediately', () => {
    mockPost.mockResolvedValue({ data: { queued: ['a', 'b'], skipped: [] } })
    const { action, setSelectedIds } = buildFixture()
    action('helloflex')
    expect(mockPost).toHaveBeenCalledWith('/sync/candidates/bulk', { ids: ['a', 'b'], system: 'helloflex' })
    expect(setSelectedIds).toHaveBeenCalledWith(new Set())
  })

  it('does nothing when the selection is empty', () => {
    const notify = vi.fn()
    const action = renderHook(() => useBackofficeCoupleBulk({
      entity: 'candidates', selectedIds: new Set(), setSelectedIds: vi.fn(), notify, t,
      targetLabel: (target) => target, ...listArgs,
    })).result.current
    action('helloflex')
    expect(mockPost).not.toHaveBeenCalled()
  })
})

describe('useBackofficeCoupleBulk · plain outcomes', () => {
  it('shows a plain success toast when everything queued', async () => {
    mockPost.mockResolvedValue({ data: { queued: ['a', 'b'], skipped: [] } })
    const { action, notify } = buildFixture()
    action('helloflex')
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(notify).toHaveBeenCalledWith('success', t('bulk.coupleQueued', { target: 'helloflex', count: 2 }))
  })

  it('shows the partial toast (warning tone by default) when some rows were skipped', async () => {
    mockPost.mockResolvedValue({ data: { queued: ['a'], skipped: ['b'] } })
    const { action, notify } = buildFixture()
    action('helloflex')
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(notify).toHaveBeenCalledWith('warning', t('bulk.coupleQueuedPartial', { target: 'helloflex', queued: 1, total: 2, skipped: 1 }))
  })

  it('maps a 404/503 to the "unavailable" info toast, never a hard error', async () => {
    mockPost.mockRejectedValue({ response: { status: 503 } })
    const { action, notify } = buildFixture()
    action('helloflex')
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(notify).toHaveBeenCalledWith('info', t('bulk.coupleUnavailable', undefined))
  })

  it('maps any other error to the generic mutate-error toast', async () => {
    mockPost.mockRejectedValue(new Error('boom'))
    const { action, notify } = buildFixture()
    action('helloflex')
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(notify).toHaveBeenCalledWith('error', t('bulk.mutateError', undefined))
  })
})

describe('useBackofficeCoupleBulk · CLAIM-1 already_queued third list', () => {
  it('counts already_queued into the total and the partial summary, never as a failure', async () => {
    mockPost.mockResolvedValue({ data: { queued: ['a'], skipped: ['b'], already_queued: ['c'] } })
    const { action, notify } = buildFixture()
    action('helloflex')
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(notify).toHaveBeenCalledWith('warning', t('bulk.coupleQueuedPartialAlreadyQueued', { target: 'helloflex', queued: 1, total: 3, already: 1, skipped: 1 }))
  })

  it('takes the already_queued branch even with zero skipped rows', async () => {
    mockPost.mockResolvedValue({ data: { queued: ['a'], skipped: [], already_queued: ['b', 'c'] } })
    const { action, notify } = buildFixture()
    action('helloflex')
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(notify).toHaveBeenCalledWith('warning', t('bulk.coupleQueuedPartialAlreadyQueued', { target: 'helloflex', queued: 1, total: 3, already: 2, skipped: 0 }))
  })

  it('respects the partialTone override (matches uses info) for the already_queued branch too', async () => {
    mockPost.mockResolvedValue({ data: { queued: ['a'], skipped: [], already_queued: ['b'] } })
    const notify = vi.fn()
    const action = renderHook(() => useBackofficeCoupleBulk({
      entity: 'matches', selectedIds: new Set(['a', 'b']), setSelectedIds: vi.fn(), notify, t,
      targetLabel: (target) => target, partialTone: 'info', ...listArgs,
    })).result.current
    action('helloflex')
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(notify).toHaveBeenCalledWith('info', expect.stringContaining('coupleQueuedPartialAlreadyQueued'))
  })

  it('does not take the already_queued branch when the field is absent (today\'s plain shape stays byte-identical)', async () => {
    mockPost.mockResolvedValue({ data: { queued: ['a'], skipped: ['b'] } })
    const { action, notify } = buildFixture()
    action('helloflex')
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(notify).not.toHaveBeenCalledWith('warning', expect.stringContaining('AlreadyQueued'))
  })

  it('uses the Reasoned variant when already_queued AND skipped are both present and reasonBreakdown resolves', async () => {
    mockPost.mockResolvedValue({ data: { queued: ['a'], skipped: ['b'], already_queued: ['c'] } })
    const notify = vi.fn()
    const reasonBreakdown = vi.fn(() => 'no HelloFlex contract type mapped')
    const action = renderHook(() => useBackofficeCoupleBulk({
      entity: 'matches', selectedIds: new Set(['a', 'b', 'c']), setSelectedIds: vi.fn(), notify, t,
      targetLabel: (target) => target, reasonBreakdown, ...listArgs,
    })).result.current
    action('helloflex')
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(reasonBreakdown).toHaveBeenCalledWith(['b'])
    expect(notify).toHaveBeenCalledWith('warning', t('bulk.coupleQueuedPartialAlreadyQueuedReasoned', { target: 'helloflex', queued: 1, total: 3, already: 1, skipped: 1, breakdown: 'no HelloFlex contract type mapped' }))
  })
})

describe('useBackofficeCoupleBulk · buildRequest and moduleGatedTargets overrides', () => {
  // Builds a hook with a HelloFlex-only route override and module gating, like matches.
  function gatedFixture() {
    const notify = vi.fn()
    const action = renderHook(() => useBackofficeCoupleBulk({
      entity: 'matches', selectedIds: new Set(['a', 'b']), setSelectedIds: vi.fn(), notify, t,
      targetLabel: (target) => target, ...listArgs,
      buildRequest: (system, ids) => system === 'helloflex' ? { url: '/matches/bulk/couple', body: { match_ids: ids, target: system } } : null,
      moduleGatedTargets: ['helloflex'],
    })).result.current
    return { notify, action }
  }

  it('posts the overridden route and body for the overridden target', () => {
    mockPost.mockResolvedValue({ data: { queued: ['a', 'b'], skipped: [] } })
    gatedFixture().action('helloflex')
    expect(mockPost).toHaveBeenCalledWith('/matches/bulk/couple', { match_ids: ['a', 'b'], target: 'helloflex' })
  })

  it('falls back to the generic sync route when buildRequest returns null', () => {
    mockPost.mockResolvedValue({ data: { queued: ['a', 'b'], skipped: [] } })
    gatedFixture().action('shiftmanager')
    expect(mockPost).toHaveBeenCalledWith('/sync/matches/bulk', { ids: ['a', 'b'], system: 'shiftmanager' })
  })

  it('reads a 403 on a gated target as module-off, but not on an ungated one', async () => {
    mockPost.mockRejectedValue({ response: { status: 403 } })
    const gated = gatedFixture()
    gated.action('helloflex')
    await vi.waitFor(() => expect(gated.notify).toHaveBeenCalled())
    expect(gated.notify).toHaveBeenCalledWith('error', t('bulk.coupleModuleOff', undefined))
    const ungated = gatedFixture()
    ungated.action('shiftmanager')
    await vi.waitFor(() => expect(ungated.notify).toHaveBeenCalled())
    expect(ungated.notify).toHaveBeenCalledWith('error', t('bulk.mutateError', undefined))
  })

  it('reads a 409 helloflex_contracts_disabled on a gated target as the contracts-off toast', async () => {
    mockPost.mockRejectedValue({ response: { status: 409, data: { code: 'helloflex_contracts_disabled' } } })
    const { action, notify } = gatedFixture()
    action('helloflex')
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(notify).toHaveBeenCalledWith('error', t('bulk.coupleContractsDisabled', undefined))
  })

  it('feeds a reason_code skip list to reasonBreakdown and uses the reasoned partial toast', async () => {
    const skipped = [{ id: 'b', reason: 'needs_contract_fields', reason_code: 'helloflex_start_date_missing' }]
    mockPost.mockResolvedValue({ data: { queued: ['a'], skipped } })
    const notify = vi.fn()
    const reasonBreakdown = vi.fn(() => '1 helloflex_start_date_missing')
    renderHook(() => useBackofficeCoupleBulk({
      entity: 'matches', selectedIds: new Set(['a', 'b']), setSelectedIds: vi.fn(), notify, t,
      targetLabel: (target) => target, reasonBreakdown, ...listArgs,
    })).result.current('helloflex')
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(reasonBreakdown).toHaveBeenCalledWith(skipped)
    expect(notify).toHaveBeenCalledWith('warning', t('bulk.coupleQueuedPartialReasoned', { target: 'helloflex', queued: 1, total: 2, skipped: 1, breakdown: '1 helloflex_start_date_missing' }))
  })
})

// HF-ENTITY-SYNC-1a: the bulk route adds `skip_reasons` ({id: code}) next to the bare `skipped` list.
describe('useBackofficeCoupleBulk · skip_reasons map', () => {
  it('derives the reasoned breakdown from the map through the shared helper when the caller passes none', async () => {
    mockPost.mockResolvedValue({ data: { queued: ['a'], skipped: ['b'], skip_reasons: { b: 'hf_ensurer_owned' } } })
    const { notify, action } = buildFixture()
    action('helloflex')
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(mockPost).toHaveBeenCalledWith('/sync/candidates/bulk', { ids: ['a', 'b'], system: 'helloflex' })
    expect(notify).toHaveBeenCalledWith('warning', t('bulk.coupleQueuedPartialReasoned', { target: 'helloflex', queued: 1, total: 2, skipped: 1, breakdown: `1 ${t('bulk.skipReasons.hf_ensurer_owned')}` }))
  })

  it('hands a caller-supplied reasonBreakdown the reasoned rows built from the map', async () => {
    mockPost.mockResolvedValue({ data: { queued: ['a'], skipped: ['b', 'c'], skip_reasons: { b: 'blocked' } } })
    const notify = vi.fn()
    const reasonBreakdown = vi.fn(() => '1 blocked')
    const action = renderHook(() => useBackofficeCoupleBulk({
      entity: 'matches', selectedIds: new Set(['a', 'b', 'c']), setSelectedIds: vi.fn(), notify, t,
      targetLabel: (target) => target, reasonBreakdown, ...listArgs,
    })).result.current
    action('helloflex')
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(reasonBreakdown).toHaveBeenCalledWith([{ id: 'b', reason_code: 'blocked' }, 'c'])
    expect(notify).toHaveBeenCalledWith('warning', t('bulk.coupleQueuedPartialReasoned', { target: 'helloflex', queued: 1, total: 3, skipped: 2, breakdown: '1 blocked' }))
  })

  it('keeps the plain partial toast when skip_reasons is empty ({}), the pre-1a shape', async () => {
    mockPost.mockResolvedValue({ data: { queued: ['a'], skipped: ['b'], skip_reasons: {} } })
    const { notify, action } = buildFixture()
    action('helloflex')
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(notify).toHaveBeenCalledWith('warning', t('bulk.coupleQueuedPartial', { target: 'helloflex', queued: 1, total: 2, skipped: 1 }))
  })
})

describe('useBackofficeCoupleBulk · LIVE-DATA-1 follow-up poll', () => {
  const pollMock = vi.mocked(pollWithBackoff)
  const pendingRow = { id: 'a', helloflexLink: { status: 'pending' } } as unknown as CoupleRow
  const linkedRow = { id: 'a', helloflexLink: { status: 'linked' } } as unknown as CoupleRow

  beforeEach(() => { queryClient.clear() })

  it('invalidates the list prefix at once after a queued POST and starts the poll with the shared delays', async () => {
    mockPost.mockResolvedValue({ data: { queued: ['a', 'b'], skipped: [] } })
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    buildFixture().action('helloflex')
    await vi.waitFor(() => expect(pollMock).toHaveBeenCalled())
    expect(spy).toHaveBeenCalledWith({ queryKey: LIST_PREFIX })
    expect(pollMock.mock.calls[0][0]).toBe(COUPLE_POLL_DELAYS_MS)
    spy.mockRestore()
  })

  it('does not poll or invalidate when nothing was queued', async () => {
    mockPost.mockResolvedValue({ data: { queued: [], skipped: ['a', 'b'] } })
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    const { notify, action } = buildFixture()
    action('helloflex')
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(pollMock).not.toHaveBeenCalled()
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  })

  it('the poll step invalidates again and reports landed only once no queued row is pending', async () => {
    mockPost.mockResolvedValue({ data: { queued: ['a'], skipped: [] } })
    queryClient.setQueryData([...LIST_PREFIX, 'p1'], [pendingRow])
    buildFixture().action('helloflex')
    await vi.waitFor(() => expect(pollMock).toHaveBeenCalled())
    const step = pollMock.mock.calls[0][1]
    const spy = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue()
    expect(await step()).toBe(false)
    expect(spy).toHaveBeenCalledWith({ queryKey: LIST_PREFIX })
    queryClient.setQueryData([...LIST_PREFIX, 'p1'], [linkedRow])
    expect(await step()).toBe(true)
    spy.mockRestore()
  })

  it('isAlive turns false after the hook unmounts, so the poll stops', async () => {
    mockPost.mockResolvedValue({ data: { queued: ['a'], skipped: [] } })
    const { action, unmount } = buildFixture()
    action('helloflex')
    await vi.waitFor(() => expect(pollMock).toHaveBeenCalled())
    const isAlive = pollMock.mock.calls[0][2]
    expect(isAlive()).toBe(true)
    unmount()
    expect(isAlive()).toBe(false)
  })
})
