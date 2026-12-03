/**
 * useSecretReveal.test (SHARED-UNIT-TEST-1 + REQUEST-ASSERT-1): one adapter call per reveal with the
 * connector and field, the value in state until hide, the FE sentence per refusal status through the real
 * i18n instance (never the server text), a connector switch that forgets and drops a late answer.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import i18n from '@/i18n'
import { useSecretReveal, revealErrorKey } from './useSecretReveal'
import { revealIntegrationSecret } from './integrationsApi'

vi.mock('./integrationsApi', () => ({ revealIntegrationSecret: vi.fn() }))
const mockReveal = revealIntegrationSecret as unknown as ReturnType<typeof vi.fn>

afterEach(() => vi.clearAllMocks())

describe('useSecretReveal', () => {
  it('reveal asks the adapter for that connector and field, keeps the value until hide', async () => {
    mockReveal.mockResolvedValueOnce('sk-live-7f3a')
    const { result } = renderHook(() => useSecretReveal('shiftmanager'))
    expect(result.current.stateOf('api_key')).toEqual({ loading: false, error: null })
    await act(() => result.current.reveal('api_key'))
    expect(mockReveal).toHaveBeenCalledTimes(1)
    expect(mockReveal).toHaveBeenCalledWith('shiftmanager', 'api_key')
    expect(result.current.stateOf('api_key')).toEqual({ value: 'sk-live-7f3a', loading: false, error: null })
    // The other field of the same card is untouched.
    expect(result.current.stateOf('auth_token')).toEqual({ loading: false, error: null })
    act(() => result.current.hide('api_key'))
    expect(result.current.stateOf('api_key')).toEqual({ loading: false, error: null })
  })

  it.each([
    [403, 'integrations.connection.secret.forbidden'],
    [404, 'integrations.connection.secret.empty'],
    [429, 'integrations.connection.secret.throttled'],
    [500, 'integrations.connection.secret.failed'],
  ])('a %s refusal renders the FE sentence of %s, never the server text', async (status, key) => {
    mockReveal.mockRejectedValueOnce({ response: { status, data: { code: 'secret_not_found', message: 'server text' } } })
    const { result } = renderHook(() => useSecretReveal('helloflex'))
    await act(() => result.current.reveal('client_secret'))
    expect(result.current.stateOf('client_secret')).toEqual({ loading: false, error: i18n.t(`settings:${key}`) })
    expect(result.current.stateOf('client_secret').error).not.toContain('server text')
    expect(revealErrorKey({ response: { status } })).toBe(key)
  })

  it('a connector switch forgets the shown value and drops a late answer of the previous connector', async () => {
    let resolveFirst: (v: string) => void = () => {}
    mockReveal.mockImplementationOnce(() => new Promise<string>((resolve) => { resolveFirst = resolve }))
    mockReveal.mockResolvedValueOnce('wz-key-0001')
    const { result, rerender } = renderHook(({ connector }: { connector: 'shiftmanager' | 'werkzoeken' }) => useSecretReveal(connector), { initialProps: { connector: 'shiftmanager' } })
    let pending: Promise<void> = Promise.resolve()
    act(() => { pending = result.current.reveal('api_key') })
    expect(result.current.stateOf('api_key').loading).toBe(true)
    rerender({ connector: 'werkzoeken' })
    expect(result.current.stateOf('api_key')).toEqual({ loading: false, error: null })
    await act(async () => { resolveFirst('sm-key-late'); await pending })
    // The Shiftmanager key never lands under the Werkzoeken card.
    expect(result.current.stateOf('api_key')).toEqual({ loading: false, error: null })
    await act(() => result.current.reveal('api_key'))
    expect(mockReveal).toHaveBeenLastCalledWith('werkzoeken', 'api_key')
    expect(result.current.stateOf('api_key').value).toBe('wz-key-0001')
  })
})
