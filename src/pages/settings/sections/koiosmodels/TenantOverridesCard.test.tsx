/**
 * TenantOverridesCard.test: the floor cost caption and the PATCH request of a saved override.
 * API-CREDITS-1: the api client is mocked, no live call.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { I18nextProvider } from 'react-i18next'
import i18n from '@/i18n'
import api from '@/lib/api'
import TenantOverridesCard from './TenantOverridesCard'
import type { KoiosModelsAdminData } from './types'

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), patch: vi.fn(), post: vi.fn() },
  unwrap: (res: { data: { data?: unknown } }) => res.data?.data ?? res.data,
}))
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ tenants: [{ id: 't1', name: 'Yesway Flex B.V.' }] }),
}))

const DATA = {
  available: [],
  flavors: { fast: 'm-fast', smart: 'm-smart', max: 'm-max' },
  catalog: [{ id: 'm-smart', label: 'Model Smart', input: 3, output: 15, legacy: false }],
  packages: {},
  routing: {},
  tenants: {},
  available_source: 'catalog',
  refreshed_at: null,
} as unknown as KoiosModelsAdminData

// Picks an option from the open portalled list of a searchable select.
async function pick(triggerName: RegExp, optionName: RegExp, index = 0) {
  await userEvent.click(screen.getAllByRole('button', { name: triggerName })[index])
  const portal = document.querySelector('[data-dropdown-portal]') as HTMLElement
  await userEvent.click(within(portal).getByText(optionName))
}

describe('TenantOverridesCard', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    vi.mocked(api.patch).mockReset()
  })

  it('shows the floor model cost caption once a floor is chosen', async () => {
    render(<I18nextProvider i18n={i18n}><TenantOverridesCard data={DATA} onSaved={vi.fn()} /></I18nextProvider>)
    await pick(/Pick a tenant/, /Yesway/)
    expect(screen.queryByText(/Floor model/)).not.toBeInTheDocument()
    await pick(/No floor/, /^Smart$/)
    expect(screen.getByText(/Floor model Model Smart: €3\.00 \/ €15\.00/)).toBeInTheDocument()
  })

  it('PATCHes the tenants section with the chosen floor', async () => {
    vi.mocked(api.patch).mockResolvedValueOnce({ data: { data: DATA } })
    render(<I18nextProvider i18n={i18n}><TenantOverridesCard data={DATA} onSaved={vi.fn()} /></I18nextProvider>)
    await pick(/Pick a tenant/, /Yesway/)
    await pick(/No floor/, /^Smart$/)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/superadmin/koios/models', {
      tenants: { t1: { allowed_flavors: null, min_flavor: 'smart' } },
    }))
  })
})
