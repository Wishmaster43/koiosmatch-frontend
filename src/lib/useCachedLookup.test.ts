/**
 * useCachedLookup — the shared fetch+cache+dedupe path every tenant-lookup hook
 * (useGenders, useFunctions, useNoteTypes, …) is built on had zero direct tests
 * before this file (audit item 8 follow-up). Covers: concurrent-mount dedupe onto
 * one GET, the cache-hit path on a later mount, the "mapFn returns null → keep the
 * fallback and don't cache" contract, invalidate() forcing a refetch, and the
 * settle-cleanup fix (98ce0b7b) — a failing fetch must never surface as an
 * unhandled promise rejection. Each test uses its OWN url so the module-scope
 * cache/inFlight maps never leak state between tests (no vi.resetModules needed).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import type { AxiosResponse } from 'axios'
import api, { getActiveTenantId } from './api'
import { useCachedLookup, dedupedGet, invalidateCachedLookup } from './useCachedLookup'

// This project's tsconfig has no @types/node (browser-only lib/types); Node's real
// `process` global exists at test runtime regardless, so declare just the two
// methods this file needs rather than pulling @types/node in app-wide for one test.
declare const process: {
  on(event: 'unhandledRejection', listener: (reason: unknown) => void): void
  off(event: 'unhandledRejection', listener: (reason: unknown) => void): void
}

// The default client is stubbed (no unwrap/unwrapList needed, this hook receives
// the raw axios response), plus getActiveTenantId — TENANT-SCOPE tests below
// override its return value per-call to simulate a bureau switch mid-session.
vi.mock('./api', () => ({ default: { get: vi.fn() }, getActiveTenantId: vi.fn(() => null) }))
const mockedGet = vi.mocked(api.get)
const mockedTenantId = vi.mocked(getActiveTenantId)

// Simple mapFn used by most tests below: pulls `value` off the response body,
// returning null when absent (mirrors every real hook's "nothing usable" guard).
const mapValue = (res: AxiosResponse): string | null => (res.data as { value: string | null }).value ?? null

// clearAllMocks() clears call history but NOT a mockReturnValue set inside a test
// (that's mockReset) — restore the "no tenant" default explicitly so a tenant
// override in one test never leaks into the next.
afterEach(() => {
  vi.clearAllMocks()
  mockedTenantId.mockReturnValue(null)
})

describe('useCachedLookup', () => {
  // (a) Two mounts firing in the same tick must dedupe onto ONE in-flight GET —
  // the whole reason this hook exists (audit item 8: 5 components, 5 identical GETs).
  it('dedupes two concurrent mounts onto a single GET', async () => {
    const url = '/test-lookup-dedupe'
    mockedGet.mockResolvedValue({ data: { value: 'shared' } } as AxiosResponse)

    const { result: a } = renderHook(() => useCachedLookup(url, mapValue, 'fallback'))
    const { result: b } = renderHook(() => useCachedLookup(url, mapValue, 'fallback'))

    await waitFor(() => expect(a.current.data).toBe('shared'))
    await waitFor(() => expect(b.current.data).toBe('shared'))
    expect(mockedGet).toHaveBeenCalledTimes(1)
  })

  // (b) Once the cache is warm, a later mount reads it synchronously — no loading
  // flash, no second network call.
  it('reuses the cache on a later mount after a successful fetch — no new GET', async () => {
    const url = '/test-lookup-cache-hit'
    mockedGet.mockResolvedValue({ data: { value: 'cached' } } as AxiosResponse)

    const first = renderHook(() => useCachedLookup(url, mapValue, 'fallback'))
    await waitFor(() => expect(first.result.current.data).toBe('cached'))
    expect(mockedGet).toHaveBeenCalledTimes(1)

    // A brand-new mount of the same url, after the cache has already settled.
    const second = renderHook(() => useCachedLookup(url, mapValue, 'fallback'))
    expect(second.result.current.data).toBe('cached')
    expect(second.result.current.loading).toBe(false)
    expect(mockedGet).toHaveBeenCalledTimes(1) // still just the one GET from `first`
  })

  // (c) mapFn returning null means "nothing usable" — the fallback stays and the
  // response is deliberately NOT cached, so the next mount retries instead of
  // freezing an empty/bad response forever.
  it('a mapFn returning null keeps the fallback and does not cache — the next mount refetches', async () => {
    const url = '/test-lookup-null-map'
    mockedGet.mockResolvedValue({ data: { value: null } } as AxiosResponse)
    const mapNull = (): string | null => null

    const first = renderHook(() => useCachedLookup(url, mapNull, 'fallback'))
    await waitFor(() => expect(first.result.current.loading).toBe(false))
    expect(first.result.current.data).toBe('fallback')
    expect(mockedGet).toHaveBeenCalledTimes(1)

    // Nothing was cached for this url — a second mount fetches again.
    renderHook(() => useCachedLookup(url, mapNull, 'fallback'))
    await waitFor(() => expect(mockedGet).toHaveBeenCalledTimes(2))
  })

  // (d) Regression guard for 98ce0b7b: the settle-cleanup chain
  // (`request.finally(...).catch(() => {})`) must swallow a rejected fetch itself —
  // without it, a failed lookup surfaced as an unhandled promise rejection on top
  // of the per-consumer .catch() that keeps the fallback.
  it('a failing fetch keeps the fallback, ends loading, and never produces an unhandled rejection', async () => {
    const url = '/test-lookup-reject'
    mockedGet.mockRejectedValue(new Error('network down'))

    const rejectionSpy = vi.fn()
    process.on('unhandledRejection', rejectionSpy)
    try {
      const { result } = renderHook(() => useCachedLookup(url, mapValue, 'fallback'))
      await waitFor(() => expect(result.current.loading).toBe(false))
      expect(result.current.data).toBe('fallback')

      // Node reports an unhandled rejection asynchronously, after the microtask
      // queue drains — give it a real tick before asserting the spy stayed silent.
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(rejectionSpy).not.toHaveBeenCalled()
    } finally {
      process.off('unhandledRejection', rejectionSpy)
    }
  })

  // (e) invalidate() deletes the cached entry — the next mount must treat it as a
  // fresh cache-miss and refetch rather than reusing the stale value.
  it('invalidate() forces the next mount to refetch', async () => {
    const url = '/test-lookup-invalidate'
    mockedGet.mockResolvedValue({ data: { value: 'v1' } } as AxiosResponse)

    const first = renderHook(() => useCachedLookup(url, mapValue, 'fallback'))
    await waitFor(() => expect(first.result.current.data).toBe('v1'))
    expect(mockedGet).toHaveBeenCalledTimes(1)

    first.result.current.invalidate()
    mockedGet.mockResolvedValue({ data: { value: 'v2' } } as AxiosResponse)

    const second = renderHook(() => useCachedLookup(url, mapValue, 'fallback'))
    await waitFor(() => expect(second.result.current.data).toBe('v2'))
    expect(mockedGet).toHaveBeenCalledTimes(2)
  })
})

// Tenant-scoping regression (bijvangst fix, 2026-08): the module-scope cache/
// inFlight maps used to key purely on `url`, so a super-admin switching bureaus
// mid-session could read the PREVIOUS tenant's lookup values (genders, functions,
// note-types, …) from cache — the same class of gap fixed on useUsers' React
// Query key (lib/queries.ts, see queries.test.ts).
describe('useCachedLookup · tenant scoping', () => {
  // (f) Same tenant, same url, second mount: one GET, cache reused — unchanged
  // behaviour, asserted explicitly so the tenant key never regresses the dedupe.
  it('reuses the cache when the tenant is unchanged', async () => {
    const url = '/test-lookup-tenant-same'
    mockedTenantId.mockReturnValue('tenant-a')
    mockedGet.mockResolvedValue({ data: { value: 'a-value' } } as AxiosResponse)

    const first = renderHook(() => useCachedLookup(url, mapValue, 'fallback'))
    await waitFor(() => expect(first.result.current.data).toBe('a-value'))
    expect(mockedGet).toHaveBeenCalledTimes(1)

    const second = renderHook(() => useCachedLookup(url, mapValue, 'fallback'))
    expect(second.result.current.data).toBe('a-value')
    expect(mockedGet).toHaveBeenCalledTimes(1) // still just the one GET
  })

  // (g) Same url, DIFFERENT active tenant: must refetch and must NOT hand back
  // tenant A's cached value to tenant B — this is the actual vulnerability.
  it('refetches (and never leaks the previous tenant\'s value) after a tenant switch', async () => {
    const url = '/test-lookup-tenant-switch'
    mockedTenantId.mockReturnValue('tenant-a')
    mockedGet.mockResolvedValue({ data: { value: 'a-value' } } as AxiosResponse)

    const forTenantA = renderHook(() => useCachedLookup(url, mapValue, 'fallback'))
    await waitFor(() => expect(forTenantA.result.current.data).toBe('a-value'))
    expect(mockedGet).toHaveBeenCalledTimes(1)

    // Simulate the switch: X-Tenant now resolves to a different tenant.
    mockedTenantId.mockReturnValue('tenant-b')
    mockedGet.mockResolvedValue({ data: { value: 'b-value' } } as AxiosResponse)

    const forTenantB = renderHook(() => useCachedLookup(url, mapValue, 'fallback'))
    await waitFor(() => expect(forTenantB.result.current.data).toBe('b-value'))
    expect(mockedGet).toHaveBeenCalledTimes(2) // a real second GET, not a cache hit
    expect(forTenantB.result.current.data).not.toBe('a-value')
  })

  // (h) invalidate() only clears the CURRENT tenant's slot — switching back to
  // tenant A afterwards must still find A's entry cached (untouched by B's call).
  it('invalidate() only clears the active tenant\'s cache slot, not other tenants\'', async () => {
    const url = '/test-lookup-tenant-invalidate'
    mockedTenantId.mockReturnValue('tenant-a')
    mockedGet.mockResolvedValue({ data: { value: 'a-value' } } as AxiosResponse)

    const forTenantA = renderHook(() => useCachedLookup(url, mapValue, 'fallback'))
    await waitFor(() => expect(forTenantA.result.current.data).toBe('a-value'))
    expect(mockedGet).toHaveBeenCalledTimes(1)

    mockedTenantId.mockReturnValue('tenant-b')
    mockedGet.mockResolvedValue({ data: { value: 'b-value' } } as AxiosResponse)
    const forTenantB = renderHook(() => useCachedLookup(url, mapValue, 'fallback'))
    await waitFor(() => expect(forTenantB.result.current.data).toBe('b-value'))
    forTenantB.result.current.invalidate() // clears only tenant-b's slot

    mockedTenantId.mockReturnValue('tenant-a')
    const backToTenantA = renderHook(() => useCachedLookup(url, mapValue, 'fallback'))
    expect(backToTenantA.result.current.data).toBe('a-value') // still cached, no 3rd GET
    expect(mockedGet).toHaveBeenCalledTimes(2)
  })
})

// dedupedGet — the shared in-flight guard extracted for LOOKUP-DEDUPE-1, used
// directly by lookupLoader.ts and useCustomFields.ts (not only through this hook).
describe('dedupedGet', () => {
  // (i) Two concurrent callers for the same url+tenant → one api.get, both resolve
  // with the exact same response.
  it('two concurrent calls share one api.get and resolve with the same response', async () => {
    const url = '/test-deduped-concurrent'
    const response = { data: { value: 'shared' } } as AxiosResponse
    let resolveGet!: (v: AxiosResponse) => void
    mockedGet.mockImplementation(() => new Promise(resolve => { resolveGet = resolve }))

    const p1 = dedupedGet(url)
    const p2 = dedupedGet(url)
    expect(mockedGet).toHaveBeenCalledTimes(1)

    resolveGet(response)
    const [r1, r2] = await Promise.all([p1, p2])
    expect(r1).toBe(response)
    expect(r2).toBe(response)
  })

  // (j) After the in-flight call settles, a later call fires a brand-new request —
  // dedupedGet is a concurrency guard, never a result cache.
  it('a call after settle fires a new request', async () => {
    const url = '/test-deduped-after-settle'
    mockedGet.mockResolvedValue({ data: { value: 'v1' } } as AxiosResponse)

    await dedupedGet(url)
    expect(mockedGet).toHaveBeenCalledTimes(1)

    await dedupedGet(url)
    expect(mockedGet).toHaveBeenCalledTimes(2)
  })

  // (k) A rejection rejects every concurrent caller and clears the in-flight slot
  // (no unhandled-rejection leak — mirrors useCachedLookup's own regression guard).
  it('a rejection rejects both concurrent callers and clears the slot', async () => {
    const url = '/test-deduped-reject'
    const error = new Error('network down')
    mockedGet.mockRejectedValueOnce(error)

    const p1 = dedupedGet(url)
    const p2 = dedupedGet(url)
    await expect(p1).rejects.toBe(error)
    await expect(p2).rejects.toBe(error)

    mockedGet.mockResolvedValueOnce({ data: { value: 'v2' } } as AxiosResponse)
    await dedupedGet(url)
    expect(mockedGet).toHaveBeenCalledTimes(2) // the slot cleared — a new call fires a real request
  })

  // (l) Different `params` on the same url must dedupe into DIFFERENT slots — e.g.
  // /custom-fields?entity_type=task must never collide with ?entity_type=candidate.
  it('different params on the same url dedupe into separate requests', async () => {
    const url = '/test-deduped-params'
    mockedGet.mockResolvedValue({ data: {} } as AxiosResponse)

    await Promise.all([
      dedupedGet(url, { params: { entity_type: 'task' } }),
      dedupedGet(url, { params: { entity_type: 'candidate' } }),
    ])
    expect(mockedGet).toHaveBeenCalledTimes(2)
  })
})

describe('dedupedGet · per-caller signal', () => {
  it('two concurrent calls with different signals make one api.get without a signal', async () => {
    const url = '/test-deduped-signal'
    mockedGet.mockImplementation(() => new Promise(() => {}))
    dedupedGet(url, { signal: new AbortController().signal })
    dedupedGet(url, { signal: new AbortController().signal })
    expect(mockedGet).toHaveBeenCalledTimes(1)
    expect((mockedGet.mock.calls[0][1] as { signal?: unknown }).signal).toBeUndefined()
  })
})

// LIVE-DATA-1: invalidateCachedLookup clears the entry and refetches mounted consumers.
describe('invalidateCachedLookup', () => {
  it('refetches a mounted consumer whose url matches the prefix', async () => {
    mockedGet.mockResolvedValueOnce({ data: { value: 'one' } } as AxiosResponse)
    const { result } = renderHook(() => useCachedLookup('/inv-test/items', mapValue, 'seed'))
    await waitFor(() => expect(result.current.data).toBe('one'))
    mockedGet.mockResolvedValueOnce({ data: { value: 'two' } } as AxiosResponse)
    act(() => invalidateCachedLookup('/inv-test'))
    await waitFor(() => expect(result.current.data).toBe('two'))
    expect(mockedGet).toHaveBeenCalledTimes(2)
  })

  it('leaves a non-matching consumer untouched', async () => {
    mockedGet.mockResolvedValueOnce({ data: { value: 'keep' } } as AxiosResponse)
    const { result } = renderHook(() => useCachedLookup('/inv-other/items', mapValue, 'seed'))
    await waitFor(() => expect(result.current.data).toBe('keep'))
    act(() => invalidateCachedLookup('/inv-test'))
    expect(mockedGet).toHaveBeenCalledTimes(1)
  })
})
