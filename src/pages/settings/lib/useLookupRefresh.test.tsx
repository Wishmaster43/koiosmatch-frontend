import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useLookupRefresh } from './useLookupRefresh'

const reload = vi.fn()
const invalidate = vi.hoisted(() => vi.fn())
vi.mock('@/context/LookupsContext', () => ({ useLookupsOptional: () => ({ reload }) }))
vi.mock('@/lib/useCachedLookup', () => ({ invalidateCachedLookup: invalidate }))

describe('useLookupRefresh', () => {
  it('reloads the context and invalidates the url prefix', () => {
    const { result } = renderHook(() => useLookupRefresh('/genders'))
    result.current()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(invalidate).toHaveBeenCalledWith('/genders')
  })
})
