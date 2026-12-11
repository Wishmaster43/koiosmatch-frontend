/**
 * Consumers whose BE write routes are not settings.update pass the real write permission
 * to the shared StatusListEditor (LOOKUP-EDITORS-READONLY-1 fix).
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import type { ComponentType } from 'react'
import PoolsSettings from './PoolsSettings'
import { SkillLevelSettings } from './SkillLevelSettings'
import ApplicationSourcesSettings from './ApplicationSourcesSettings'
import ContactFunctionsSettings from './ContactFunctionsSettings'
import CustomerSourcesSettings from './customers/CustomerSourcesSettings'

const hasPermission = vi.fn(() => true)
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission }) }))
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual('@/lib/api')
  return { ...actual, default: { get: vi.fn().mockResolvedValue({ data: [] }), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }
})
vi.mock('@/lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }))

afterEach(() => hasPermission.mockClear())

const cases: Array<[string, ComponentType, string]> = [
  ['pools', PoolsSettings, 'candidates.update'],
  ['skill levels', SkillLevelSettings, 'candidates.update'],
  ['candidate sources', ApplicationSourcesSettings, 'candidates.update'],
  ['customer sources', CustomerSourcesSettings, 'customers.update'],
  ['contact functions', ContactFunctionsSettings, 'customers.update'],
]

describe('list consumers with a non-settings write permission', () => {
  it.each(cases)('%s asks for its own write permission', async (_name, Component, permission) => {
    render(<Component />)
    await waitFor(() => expect(hasPermission).toHaveBeenCalledWith(permission))
    expect(hasPermission).not.toHaveBeenCalledWith('settings.update')
  })
})
