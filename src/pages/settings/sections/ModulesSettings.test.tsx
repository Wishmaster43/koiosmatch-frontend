/**
 * ModulesSettings — audit finding: the tier picker (hand-rolled radio cards, hardcoded
 * white check) and the add-on switch (hand-rolled toggle, hardcoded white thumb) now
 * use the shared SegmentedControl / Toggle. Covers the same tier/addon payload the
 * hand-rolled version sent, plus the stopPropagation regression guard: clicking the
 * Toggle directly must not ALSO fire the row's own onClick (which would silently
 * toggle the addon back off in the same click). Add-on names and descriptions now come
 * from i18n (modules.addon.{id} and modules.addonDesc.{id}) instead of hardcoded.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import userEvent from '@testing-library/user-event'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import ModulesSettings from './ModulesSettings'

const mockGet = vi.fn()
const mockPut = vi.fn()
vi.mock('@/lib/api', () => ({ default: { get: (...a: unknown[]) => mockGet(...a), put: (...a: unknown[]) => mockPut(...a) } }))
// Mock i18n to return keys as-is (like translation keys), so we can find elements by key names in tests.
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }))
vi.mock('./tiers/BillingTiersCard', () => ({ default: () => <div data-testid="billing-tiers-card" /> }))
vi.mock('@/i18n', () => ({ LOCALE_BY_LANG: { nl: 'nl-NL', en: 'en-GB' } }))
const mockRefreshUser = vi.fn()
// The active bureau of the session; null = a super admin before the bureau pick (PKG-NO-TENANT-1).
let mockTenant: { id: string } | null = { id: 't1' }
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ activeTenant: mockTenant, refreshUser: mockRefreshUser }) }))

const invalidate = vi.fn()
// Render inside a QueryClientProvider whose invalidation is observed.
const renderPage = () => {
  const qc = new QueryClient()
  qc.invalidateQueries = ((...a: unknown[]) => { invalidate(...a); return Promise.resolve() }) as never
  return render(<QueryClientProvider client={qc}><ModulesSettings /></QueryClientProvider>)
}

beforeEach(() => { mockGet.mockReset(); mockPut.mockReset(); mockRefreshUser.mockReset(); invalidate.mockReset(); mockTenant = { id: 't1' } })

describe('ModulesSettings', () => {
  // PKG-NO-TENANT-1: without an active bureau the screen says so instead of fetching forever.
  it('shows the no-bureau notice instead of the loading line when no bureau is active, and fetches nothing', () => {
    mockTenant = null
    renderPage()
    expect(screen.getByText('modules.noTenant')).toBeInTheDocument()
    expect(screen.queryByText('modules.loading')).not.toBeInTheDocument()
    expect(mockGet).not.toHaveBeenCalled()
  })

  it('renders the seeded tier as the checked SegmentedControl radio', async () => {
    mockGet.mockResolvedValue({ data: { package: 'pro', addons: ['reports'] } })
    renderPage()
    // MODULES-SUBTABS-1: the package group sits behind its own sub-tab now.
    await userEvent.click(await screen.findByRole('tab', { name: 'modules.tabs.package' }))

    const proRadio = await screen.findByRole('radio', { name: /Koios Pro/ })
    expect(proRadio).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: /Koios Core/ })).toHaveAttribute('aria-checked', 'false')
  })

  it('picking a different tier and saving PUTs the new package', async () => {
    mockGet.mockResolvedValue({ data: { package: 'core', addons: [] } })
    mockPut.mockResolvedValue({ data: {} })
    renderPage()
    // MODULES-SUBTABS-1: the package group sits behind its own sub-tab now.
    await userEvent.click(await screen.findByRole('tab', { name: 'modules.tabs.package' }))

    await screen.findByRole('radio', { name: /Koios Core/ })
    fireEvent.click(screen.getByRole('radio', { name: /Koios Enterprise/ }))
    fireEvent.click(screen.getByText('modules.activate'))

    await waitFor(() => expect(mockPut).toHaveBeenCalledWith(
      '/tenant-modules', expect.objectContaining({ tenant_id: 't1', package: 'enterprise', addons: [] })))
  })

  // Regression guard for the stopPropagation fix: clicking the Toggle switch itself
  // must add exactly ONE addon, not toggle it on then immediately back off via the
  // row's own bubbling onClick.
  it('clicking the addon Toggle switch toggles it exactly once, not twice', async () => {
    mockGet.mockResolvedValue({ data: { package: 'core', addons: [] } })
    mockPut.mockResolvedValue({ data: {} })
    renderPage()
    // MODULES-SUBTABS-1: the package group sits behind its own sub-tab now.
    await userEvent.click(await screen.findByRole('tab', { name: 'modules.tabs.package' }))

    const reportsToggle = await screen.findByRole('switch', { name: 'modules.addon.reports' })
    fireEvent.click(reportsToggle)
    fireEvent.click(screen.getByText('modules.activate'))

    await waitFor(() => expect(mockPut).toHaveBeenCalledWith(
      '/tenant-modules', expect.objectContaining({ addons: ['reports'] })))
  })

  // MODULES-USERS-SUBTAB-1 + TASK F (30-08, tiers sub-tab placed second):
  // the five sub-tabs render in order pricing, tiers, budgets, package, users.
  it('renders the users sub-tab after package', async () => {
    mockGet.mockResolvedValue({ data: { package: 'core', addons: [] } })
    renderPage()
    const tabs = await screen.findAllByRole('tab')
    const labels = tabs.map((tab) => tab.textContent)
    expect(labels).toEqual([
      'modules.tabs.pricing', 'modules.tabs.tiers', 'modules.tabs.budgets',
      'modules.tabs.package', 'modules.tabs.users',
    ])
  })

  // TASK F: the new 'tiers' sub-tab renders the (mocked) BillingTiersCard.
  it('renders BillingTiersCard on the tiers sub-tab', async () => {
    mockGet.mockResolvedValue({ data: { package: 'core', addons: [] } })
    renderPage()
    await userEvent.click(await screen.findByRole('tab', { name: 'modules.tabs.tiers' }))
    expect(await screen.findByTestId('billing-tiers-card')).toBeInTheDocument()
  })

  // Add-on names and descriptions come from i18n modules.addon.{id} and modules.addonDesc.{id}.
  // B-28: the invoicing add-on was removed from the catalogue (platform invoicing is
  // not a tenant add-on), so exactly four add-on switches remain.
  it('renders the four add-ons and no invoicing add-on (B-28)', async () => {
    mockGet.mockResolvedValue({ data: { package: 'pro', addons: [] } })
    renderPage()
    await userEvent.click(await screen.findByRole('tab', { name: 'modules.tabs.package' }))

    const switches = await screen.findAllByRole('switch')
    expect(switches).toHaveLength(4)
    expect(switches.map(s => s.getAttribute('aria-label'))).not.toContain('modules.addon.invoicing')
  })

  // Legacy package notice: when package is null, display a migration prompt.
  it('renders a legacy package notice when package is null', async () => {
    mockGet.mockResolvedValue({ data: { package: null, addons: [] } })
    renderPage()
    await userEvent.click(await screen.findByRole('tab', { name: 'modules.tabs.package' }))

    expect(await screen.findByText('modules.legacyPackage')).toBeInTheDocument()
  })

  // No legacy notice when package is a valid tier.
  it('does not render legacy notice for valid packages', async () => {
    mockGet.mockResolvedValue({ data: { package: 'enterprise', addons: ['reports'] } })
    renderPage()
    await userEvent.click(await screen.findByRole('tab', { name: 'modules.tabs.package' }))

    const notices = screen.queryAllByText('modules.legacyPackage')
    expect(notices).toHaveLength(0)
  })

  // MODULES-SAVE-FEEDBACK-1: pending toggle shows the caption and keeps the saved face; saving flips it.
  it('shows the unsaved caption until saved, then refreshes user and integrations caches', async () => {
    mockGet.mockResolvedValue({ data: { package: 'core', addons: [] } })
    mockPut.mockResolvedValue({ data: {} })
    renderPage()
    await userEvent.click(await screen.findByRole('tab', { name: 'modules.tabs.package' }))
    const sw = await screen.findByRole('switch', { name: 'modules.addon.hf' })
    const row = sw.closest('div[style*="cursor"]') as HTMLElement
    expect(screen.queryByText('modules.unsaved')).toBeNull()
    fireEvent.click(sw)
    expect(screen.getByText('modules.unsaved')).toBeInTheDocument()
    expect(row.style.background).toContain('--surface')
    fireEvent.click(screen.getByText('modules.activate'))
    await waitFor(() => expect(mockPut).toHaveBeenCalledWith(
      '/tenant-modules', expect.objectContaining({ tenant_id: 't1', addons: ['hf'] })))
    await waitFor(() => expect(screen.queryByText('modules.unsaved')).toBeNull())
    expect(row.style.background).toContain('--color-success-bg')
    expect(mockRefreshUser).toHaveBeenCalled()
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['integrations'] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['integrations', 'health'] })
  })

  // A failed focus refetch is no longer swallowed: the screen keeps its data and shows a dismissible banner.
  it('shows a refresh banner when the focus refetch fails, and clears it on the next success', async () => {
    // Route-based mock: child cards also GET other routes; only /tenant-modules is scripted per call.
    let modulesOutcome: 'ok' | 'fail' = 'ok'
    mockGet.mockImplementation((url: string) => {
      if (url !== '/tenant-modules') return Promise.resolve({ data: {} })
      return modulesOutcome === 'ok' ? Promise.resolve({ data: { package: 'core', addons: [] } }) : Promise.reject(new Error('offline'))
    })
    renderPage()
    await screen.findByRole('tab', { name: 'modules.tabs.package' })
    expect(screen.queryByText('modules.refreshError')).toBeNull()
    modulesOutcome = 'fail'
    fireEvent.focus(window)
    expect(await screen.findByText('modules.refreshError')).toBeInTheDocument()
    expect(mockGet).toHaveBeenCalledWith('/tenant-modules', { params: { tenant_id: 't1' } })
    modulesOutcome = 'ok'
    fireEvent.focus(window)
    await waitFor(() => expect(screen.queryByText('modules.refreshError')).toBeNull())
  })
})
