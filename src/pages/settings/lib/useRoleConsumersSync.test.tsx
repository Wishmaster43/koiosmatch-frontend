/**
 * useRoleConsumersSync (LIVE-DATA-1 rule 3): the shared post-write sync of the role editors invalidates the
 * ['roles'] key prefix and reloads the current user; it tolerates an auth context without refreshUser.
 */
import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const invalidate = vi.fn()
const refreshUser = vi.fn()
let authValue: { refreshUser?: () => Promise<void> } | null = { refreshUser }
vi.mock('@tanstack/react-query', async orig => ({ ...(await orig<typeof import('@tanstack/react-query')>()), useQueryClient: () => ({ invalidateQueries: invalidate }) }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => authValue }))

import { useRoleConsumersSync } from './useRoleConsumersSync'

describe('useRoleConsumersSync', () => {
  it('invalidates the roles key prefix and reloads the current user', () => {
    const { result } = renderHook(() => useRoleConsumersSync())
    act(() => result.current())
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['roles'] })
    expect(refreshUser).toHaveBeenCalledTimes(1)
  })

  it('still invalidates when the auth context has no refreshUser', () => {
    authValue = {}
    invalidate.mockClear()
    const { result } = renderHook(() => useRoleConsumersSync())
    act(() => result.current())
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['roles'] })
  })
})
