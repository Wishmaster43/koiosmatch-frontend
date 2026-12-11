import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useListWriteGate } from './useListWriteGate'

const mockHasPermission = vi.fn()
let mockAuth: { hasPermission: (p: string) => boolean } | null = null
vi.mock('@/context/AuthContext', () => ({ useAuth: () => mockAuth }))

beforeEach(() => { mockHasPermission.mockReset(); mockAuth = { hasPermission: mockHasPermission } })

describe('useListWriteGate', () => {
  it('allows writing when the user holds settings.update and asks for that permission by default', () => {
    mockHasPermission.mockReturnValue(true)
    const { result } = renderHook(() => useListWriteGate())
    expect(result.current.canWrite).toBe(true)
    expect(mockHasPermission).toHaveBeenCalledWith('settings.update')
  })

  it('blocks writing for a view-only user', () => {
    mockHasPermission.mockReturnValue(false)
    expect(renderHook(() => useListWriteGate()).result.current.canWrite).toBe(false)
  })

  it('checks a custom permission when given one', () => {
    mockHasPermission.mockImplementation((p: string) => p === 'tasks.update')
    expect(renderHook(() => useListWriteGate('tasks.update')).result.current.canWrite).toBe(true)
    expect(renderHook(() => useListWriteGate()).result.current.canWrite).toBe(false)
  })

  it('does not gate when no auth provider is mounted', () => {
    mockAuth = null
    expect(renderHook(() => useListWriteGate()).result.current.canWrite).toBe(true)
  })
})
