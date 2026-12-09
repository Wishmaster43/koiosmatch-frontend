/**
 * matchingSettingsQuery — the shared readers hit the right routes, a non-object body is
 * an error, and the write helper invalidates the matching prefix.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import apiClient from '@/lib/api'
import { queryClient } from '@/lib/queryClient'
import { useMatchingSettingsRow, useSettingsFlat, invalidateMatchingSettings } from './matchingSettingsQuery'

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...actual, default: { get: vi.fn() } }
})
const api = apiClient as unknown as { get: ReturnType<typeof vi.fn> }

const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>

beforeEach(() => { queryClient.clear() })
afterEach(() => vi.clearAllMocks())

describe('matchingSettingsQuery', () => {
  it('GETs /settings/matching with the abort signal and returns the object', async () => {
    api.get.mockResolvedValue({ data: { data: { strictness: 'balanced' } } })
    const { result } = renderHook(() => useMatchingSettingsRow(), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual({ strictness: 'balanced' }))
    expect(api.get).toHaveBeenCalledWith('/settings/matching', expect.objectContaining({ signal: expect.anything() }))
  })

  it('reads an array body as an error, never as saved values', async () => {
    api.get.mockResolvedValue({ data: { data: [] } })
    const { result } = renderHook(() => useMatchingSettingsRow(), { wrapper })
    await waitFor(() => expect(result.current.isError).toBe(true))
  })

  it('GETs the flat /settings map', async () => {
    api.get.mockResolvedValue({ data: { vacancy_leads_notify_mode: 'team' } })
    const { result } = renderHook(() => useSettingsFlat(), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual({ vacancy_leads_notify_mode: 'team' }))
    expect(api.get).toHaveBeenCalledWith('/settings', expect.objectContaining({ signal: expect.anything() }))
  })

  it('invalidateMatchingSettings invalidates the matching prefix', () => {
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    invalidateMatchingSettings()
    expect(spy).toHaveBeenCalledWith({ queryKey: ['settings', 'matching'] })
    spy.mockRestore()
  })
})
