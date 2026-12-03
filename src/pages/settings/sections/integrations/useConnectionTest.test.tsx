/**
 * useConnectionTest.test: the probe state of the connection card (SM-TEST-PER-BLOCK-1): a block run
 * stores ITS block out of either answer shape, a whole-connector run stores the outcome, a thrown 422
 * body is the outcome, any other failure reads as unreachable, and a connector switch resets.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import i18n from '@/i18n'
import { useConnectionTest, pickBlock } from './useConnectionTest'
import { testIntegration } from './integrationsApi'

vi.mock('./integrationsApi', () => ({ testIntegration: vi.fn() }))
const mockTest = testIntegration as unknown as ReturnType<typeof vi.fn>

afterEach(() => vi.clearAllMocks())

const DUAL = {
  ok: false,
  results: {
    token_api: { ok: true, connected_as: 'acme.shiftmanager.pro' },
    company_api: { ok: false, reason_code: 'not_configured' as const, message: 'Company and auth token are not both set.' },
  },
  correlation_id: 'corr-7',
}

describe('pickBlock', () => {
  it('reads the asked block out of a dual answer and carries the correlation id', () => {
    expect(pickBlock(DUAL, 'company_api')).toEqual({ ok: false, reason_code: 'not_configured', message: 'Company and auth token are not both set.', correlation_id: 'corr-7' })
    expect(pickBlock(DUAL, 'token_api')).toEqual({ ok: true, connected_as: 'acme.shiftmanager.pro', correlation_id: 'corr-7' })
  })

  it('maps a legacy success and a legacy failure onto the block shape', () => {
    expect(pickBlock({ ok: true, connected_as: 'Bureau Z', details: {} }, 'token_api')).toEqual({ ok: true, connected_as: 'Bureau Z' })
    expect(pickBlock({ ok: false, reason_code: 'auth_failed', message: 'Rejected.', correlation_id: 'c-1' }, 'token_api'))
      .toEqual({ ok: false, reason_code: 'auth_failed', message: 'Rejected.', correlation_id: 'c-1' })
  })
})

describe('useConnectionTest', () => {
  it('a block run asks the adapter for that block, stores only that block and settles', async () => {
    mockTest.mockResolvedValue(DUAL)
    const onSettled = vi.fn()
    const { result } = renderHook(() => useConnectionTest('shiftmanager', onSettled))
    await act(() => result.current.run('company_api'))
    expect(mockTest).toHaveBeenCalledWith('shiftmanager', 'company_api')
    expect(result.current.blockResults).toEqual({ company_api: { ...DUAL.results.company_api, correlation_id: 'corr-7', tested_at: expect.any(String) } })
    // The stamp is an ISO string of the settle time.
    expect(new Date(result.current.blockResults.company_api!.tested_at!).toISOString()).toBe(result.current.blockResults.company_api!.tested_at)
    expect(result.current.result).toBeNull()
    expect(result.current.testing).toBeNull()
    expect(onSettled).toHaveBeenCalledTimes(1)
    // No passed probe yet, so no fresh identity.
    expect(result.current.freshConnectedAs).toBeNull()
  })

  it('a thrown 422 body is the block outcome; a passed block feeds freshConnectedAs', async () => {
    mockTest.mockRejectedValueOnce({ response: { data: { ok: false, reason_code: 'auth_failed', message: 'Rejected.', correlation_id: 'c-2' } } })
    const { result } = renderHook(() => useConnectionTest('shiftmanager', () => {}))
    await act(() => result.current.run('token_api'))
    expect(result.current.blockResults.token_api).toEqual({ ok: false, reason_code: 'auth_failed', message: 'Rejected.', correlation_id: 'c-2', tested_at: expect.any(String) })

    mockTest.mockResolvedValueOnce({ ok: true, connected_as: 'company acme', details: {} })
    await act(() => result.current.run('company_api'))
    expect(result.current.blockResults.company_api).toEqual({ ok: true, connected_as: 'company acme', tested_at: expect.any(String) })
    expect(result.current.freshConnectedAs).toBe('company acme')
  })

  it('a non-422 failure reads as unreachable with the translated sentence', async () => {
    mockTest.mockRejectedValueOnce(new Error('network'))
    const { result } = renderHook(() => useConnectionTest('shiftmanager', () => {}))
    await act(() => result.current.run('token_api'))
    expect(result.current.blockResults.token_api).toEqual({ ok: false, reason_code: 'unreachable', message: i18n.t('settings:integrations.connection.testFailed'), tested_at: expect.any(String) })
  })

  it('a whole-connector run stores the outcome and feeds freshConnectedAs; a connector switch resets', async () => {
    mockTest.mockResolvedValue({ ok: true, connected_as: 'Bureau Y', details: {} })
    const { result, rerender } = renderHook(({ connector }: { connector: 'helloflex' | 'werkzoeken' }) => useConnectionTest(connector, () => {}), { initialProps: { connector: 'helloflex' } })
    await act(() => result.current.run())
    expect(mockTest).toHaveBeenCalledWith('helloflex')
    expect(result.current.result).toEqual({ ok: true, connected_as: 'Bureau Y', details: {} })
    expect(result.current.freshConnectedAs).toBe('Bureau Y')
    expect(result.current.legacyTestedAt).toEqual(expect.any(String))
    rerender({ connector: 'werkzoeken' })
    expect(result.current.result).toBeNull()
    expect(result.current.blockResults).toEqual({})
    expect(result.current.legacyTestedAt).toBeNull()
  })
})
