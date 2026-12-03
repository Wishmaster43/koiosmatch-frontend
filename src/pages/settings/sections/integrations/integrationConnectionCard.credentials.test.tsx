/** integrationConnectionCard · dual credentials and sync line (split from integrationConnectionCard.test.tsx; SM-CREDS-2 company_api group and the Shiftmanager last-sync status line). */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '@/i18n'
import IntegrationConnectionCard from './IntegrationConnectionCard'
import {
  getIntegrationSettings,
  putIntegrationSettings,
  testIntegration,
} from './integrationsApi'

// The health hook is mocked: no QueryClient; refresh is asserted in the health tests.
const mockRefresh = vi.fn()
// The webhook block owns its own query and permission gate (covered in IntegrationWebhookBlock.test).
vi.mock('./useHelloflexWebhook', () => ({ useHelloflexWebhook: () => ({ status: null, isLoading: false, register: () => {}, unregister: () => {}, busy: false }) }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => false }) }))
vi.mock('./useIntegrationHealth', () => ({
  useIntegrationHealth: () => ({ health: { state: 'unknown', errorCode: null, errorMessage: null, checkedAt: null }, refresh: mockRefresh }),
}))

// HF-ACTIVITY-ROWS-CARD-FE-1: the activity block has its own suite; here only the host's connector gate matters.
vi.mock('./HelloflexActivityCard', () => ({ default: () => <div data-testid="helloflex-activity-card" /> }))
vi.mock('./integrationsApi', () => ({
  getIntegrationSettings: vi.fn(),
  putIntegrationSettings: vi.fn(),
  testIntegration: vi.fn(),
}))

const t = (key: string, opts?: Record<string, unknown>) => i18n.t(key, { ns: 'settings', ...opts })
const mockGet = getIntegrationSettings as unknown as ReturnType<typeof vi.fn>
const mockPut = putIntegrationSettings as unknown as ReturnType<typeof vi.fn>
const mockTest = testIntegration as unknown as ReturnType<typeof vi.fn>
// SM-TEST-PER-BLOCK-1: one test button per credential group, named after the group.
const groupTestLabel = (titleKey: string) => t('integrations.connection.testGroup', { group: t(titleKey) })

afterEach(() => vi.clearAllMocks())

// Waits out the load-once effect and returns once the title has rendered.
async function renderCard(connector: 'shiftmanager' | 'helloflex' | 'werkzoeken') {
  render(<IntegrationConnectionCard connector={connector} />)
  await screen.findByText(t('integrations.connection.title'))
}

// SM-CREDS-2: both Shiftmanager credential sets on one card; the BE always sends
// subdomain/company/has_auth_token, so every spec field shows.
describe('SM-CREDS-2 dual credentials', () => {
  // (b) new GET shape → both groups render.
  it('renders both credential groups once the GET carries subdomain + has_auth_token', async () => {
    mockGet.mockResolvedValue({
      two_way: true, subdomain: 'yesway', base_url: null, has_api_key: true,
      company: 'yesway-nl', has_auth_token: true, connected_as: 'Bureau X',
    })
    await renderCard('shiftmanager')
    expect(screen.getByText(t('integrations.connection.tokenApiTitle'))).toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.companyApiTitle'))).toBeInTheDocument()
    expect(screen.getByDisplayValue('yesway')).toBeInTheDocument()
    expect(screen.getByDisplayValue('yesway-nl')).toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.authToken'))).toBeInTheDocument()
  })

  // has_auth_token: false shows the group (Yesway's first save, before any auth_token was ever set).
  it('shows the company_api group when has_auth_token is present but false', async () => {
    mockGet.mockResolvedValue({
      two_way: true, subdomain: 'yesway', base_url: null, has_api_key: true,
      company: null, has_auth_token: false, connected_as: null,
    })
    await renderCard('shiftmanager')
    expect(screen.getByText(t('integrations.connection.companyApiTitle'))).toBeInTheDocument()
    expect(screen.getByLabelText(t('integrations.connection.company'))).toBeInTheDocument()
    expect(screen.getByLabelText(t('integrations.connection.authToken'))).toBeInTheDocument()
  })

  // Save body carries subdomain/company/auth_token exactly, secrets only when dirty.
  it('saves subdomain + company + both typed secrets in one PUT body', async () => {
    mockGet.mockResolvedValue({
      two_way: true, subdomain: 'old-sub', base_url: null, has_api_key: true,
      company: 'old-co', has_auth_token: true, connected_as: null,
    })
    mockPut.mockResolvedValue({
      two_way: true, subdomain: 'new-sub', base_url: null, has_api_key: true,
      company: 'new-co', has_auth_token: true, connected_as: null,
    })
    const user = userEvent.setup()
    await renderCard('shiftmanager')

    const subdomainInput = screen.getByLabelText(t('integrations.connection.subdomain'))
    await user.clear(subdomainInput)
    await user.type(subdomainInput, 'new-sub')
    const companyInput = screen.getByLabelText(t('integrations.connection.company'))
    await user.clear(companyInput)
    await user.type(companyInput, 'new-co')
    const apiKeyInput = screen.getByLabelText(t('integrations.connection.apiKey'))
    await user.type(apiKeyInput, 'new-api-key')
    const authTokenInput = screen.getByLabelText(t('integrations.connection.authToken'))
    await user.type(authTokenInput, 'new-auth-token')
    await user.click(screen.getByRole('button', { name: t('common.save') }))

    await waitFor(() => expect(mockPut).toHaveBeenCalled())
    const [connectorArg, body] = mockPut.mock.calls[0]
    expect(connectorArg).toBe('shiftmanager')
    // Exact body: no extra key (base_url, a has_* leak, …) rides along.
    expect(body).toEqual({
      two_way: true,
      subdomain: 'new-sub',
      api_key: 'new-api-key',
      company: 'new-co',
      auth_token: 'new-auth-token',
    })
  })

  // Clearing auth_token sends null, distinct from an untouched api_key.
  it('sends auth_token: null on explicit clear, and never sends an untouched secret', async () => {
    mockGet.mockResolvedValue({
      two_way: true, subdomain: 'yesway', base_url: null, has_api_key: true,
      company: 'yesway-nl', has_auth_token: true, connected_as: null,
    })
    mockPut.mockResolvedValue({
      two_way: true, subdomain: 'yesway', base_url: null, has_api_key: true,
      company: 'yesway-nl', has_auth_token: false, connected_as: null,
    })
    const user = userEvent.setup()
    await renderCard('shiftmanager')
    // Both api_key and auth_token are "Set" here, so two clear buttons render —
    // auth_token's is the second (it follows api_key in the token_api/company_api order).
    const clearButtons = screen.getAllByRole('button', { name: t('integrations.connection.clearSecret') })
    await user.click(clearButtons[1])
    await user.click(screen.getByRole('button', { name: t('common.save') }))
    await waitFor(() => expect(mockPut).toHaveBeenCalled())
    const [, body] = mockPut.mock.calls[0]
    expect(body.auth_token).toBeNull()
    expect(body).not.toHaveProperty('api_key')
    // The group stays visible after save even though has_auth_token is now
    // false — the field key is still present, so it can be re-entered.
    expect(screen.getByText(t('integrations.connection.companyApiTitle'))).toBeInTheDocument()
  })

  // SM-TEST-PER-BLOCK-1: an unsaved edit disables BOTH group buttons and says "save first" once; nothing is posted.
  it('disables both group buttons while dirty with one save-first caption', async () => {
    mockGet.mockResolvedValue({
      two_way: true, subdomain: 'yesway', base_url: null, has_api_key: true,
      company: 'yesway-nl', has_auth_token: true, connected_as: null,
    })
    await renderCard('shiftmanager')
    await userEvent.type(screen.getByDisplayValue('yesway'), 'x')
    expect(screen.getByRole('button', { name: groupTestLabel('integrations.connection.tokenApiTitle') })).toBeDisabled()
    expect(screen.getByRole('button', { name: groupTestLabel('integrations.connection.companyApiTitle') })).toBeDisabled()
    expect(screen.getAllByText(t('integrations.connection.saveBeforeTest'))).toHaveLength(1)
    expect(mockTest).not.toHaveBeenCalled()
  })

  // SM-TEST-PER-BLOCK-1: while one block runs, its button names the running block and the other button waits.
  it('names the running block on its button and disables the other block until the probe settles', async () => {
    mockGet.mockResolvedValue({
      two_way: true, subdomain: 'yesway', base_url: null, has_api_key: true,
      company: 'yesway-nl', has_auth_token: true, connected_as: null,
    })
    let settle: (body: unknown) => void = () => {}
    mockTest.mockReturnValue(new Promise((resolve) => { settle = resolve }))
    const user = userEvent.setup()
    await renderCard('shiftmanager')
    await user.click(screen.getByRole('button', { name: groupTestLabel('integrations.connection.tokenApiTitle') }))
    const running = await screen.findByRole('button', { name: t('integrations.connection.testingGroup', { group: t('integrations.connection.tokenApiTitle') }) })
    expect(running).toBeDisabled()
    expect(screen.getByRole('button', { name: groupTestLabel('integrations.connection.companyApiTitle') })).toBeDisabled()
    settle({ ok: true, results: { token_api: { ok: true, connected_as: 'Bureau X' }, company_api: { ok: true, connected_as: 'Bureau X' } }, correlation_id: 'corr-10' })
    await screen.findByRole('button', { name: groupTestLabel('integrations.connection.tokenApiTitle') })
    expect(screen.getByRole('button', { name: groupTestLabel('integrations.connection.companyApiTitle') })).toBeEnabled()
    expect(mockRefresh).toHaveBeenCalledTimes(1)
  })

  // SM-CARD-STATE-1: an active row always states its state, with the sync stamp or "no sync yet".
  it('renders the active state line with noSyncYet when active but never synced, and the inactive line otherwise', async () => {
    mockGet.mockResolvedValue({
      two_way: true, subdomain: 'yesway', base_url: null, has_api_key: true,
      company: null, has_auth_token: false, connected_as: null, active: true, last_synced_at: null,
    })
    await renderCard('shiftmanager')
    expect(screen.getByText(t('integrations.connection.activeState'))).toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.noSyncYet'))).toBeInTheDocument()
    expect(screen.queryByText(t('integrations.connection.notActiveYet'))).not.toBeInTheDocument()
  })

  it('renders the inactive state line when the row is not active', async () => {
    mockGet.mockResolvedValue({
      two_way: true, subdomain: 'yesway', base_url: null, has_api_key: true,
      company: null, has_auth_token: false, connected_as: null, active: false, last_synced_at: null,
    })
    await renderCard('shiftmanager')
    expect(screen.getByText(t('integrations.connection.inactiveState'))).toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.notActiveYet'))).toBeInTheDocument()
    expect(screen.queryByText(t('integrations.connection.activeState'))).not.toBeInTheDocument()
  })

  // SM-CARD-STATE-1: a settled block test shows when it ran (client stamp, DD-MM-YYYY HH:mm).
  it('shows the tested-at caption under the block result after a test', async () => {
    mockGet.mockResolvedValue({
      two_way: true, subdomain: 'yesway', base_url: null, has_api_key: true,
      company: 'yesway-nl', has_auth_token: true, connected_as: null,
    })
    mockTest.mockResolvedValue({ ok: true, connected_as: 'Bureau X', details: {} })
    const user = userEvent.setup()
    await renderCard('shiftmanager')
    const re = new RegExp(t('integrations.connection.testedAt', { date: 'X' }).replace('X', '\\d{2}-\\d{2}-\\d{4} \\d{2}:\\d{2}'))
    expect(screen.queryByText(re)).toBeNull()
    await user.click(screen.getByRole('button', { name: groupTestLabel('integrations.connection.tokenApiTitle') }))
    expect(await screen.findByText(re)).toBeInTheDocument()
  })

  // SM-TEST-PER-BLOCK-1: each group's button tests ITS block; each line lands under its own group.
  it('tests each credential block behind its own button and shows each block its own line', async () => {
    mockGet.mockResolvedValue({
      two_way: true, subdomain: 'yesway', base_url: null, has_api_key: true,
      company: 'yesway-nl', has_auth_token: true, connected_as: null,
    })
    mockTest.mockResolvedValue({
      ok: false,
      results: {
        token_api: { ok: true, connected_as: 'Bureau X' },
        company_api: { ok: false, reason_code: 'not_configured', message: 'No auth token set.' },
      },
      correlation_id: 'corr-9',
    })
    const user = userEvent.setup()
    await renderCard('shiftmanager')
    // No "test both" button any more: the two group buttons are the only test actions on the card.
    expect(screen.queryByRole('button', { name: t('integrations.connection.test') })).toBeNull()
    await user.click(screen.getByRole('button', { name: groupTestLabel('integrations.connection.tokenApiTitle') }))
    // The name shows twice: on the block line AND in the header's connected-as line (a passed block feeds it).
    expect((await screen.findAllByText(t('integrations.connection.testOk', { name: 'Bureau X' }))).length).toBeGreaterThan(0)
    // REQUEST-ASSERT-1: the token button asked for the token block, and only that call was made so far.
    expect(mockTest).toHaveBeenCalledTimes(1)
    expect(mockTest).toHaveBeenCalledWith('shiftmanager', 'token_api')
    // The company block has not been tested yet, so its line is absent.
    expect(screen.queryByText(new RegExp(t('integrations.reason.not_configured')))).toBeNull()

    await user.click(screen.getByRole('button', { name: groupTestLabel('integrations.connection.companyApiTitle') }))
    await screen.findByText(new RegExp(t('integrations.reason.not_configured')))
    expect(mockTest).toHaveBeenLastCalledWith('shiftmanager', 'company_api')
    // The token line survives the company test.
    expect(screen.getAllByText(t('integrations.connection.testOk', { name: 'Bureau X' })).length).toBeGreaterThan(0)
  })

  // A legacy single-outcome answer (no `results`) still lands on the tested block's line.
  it('renders a legacy single outcome on the tested block line', async () => {
    mockGet.mockResolvedValue({
      two_way: true, subdomain: 'yesway', base_url: null, has_api_key: true,
      company: 'yesway-nl', has_auth_token: true, connected_as: null,
    })
    mockTest.mockResolvedValue({ ok: true, connected_as: 'Bureau Z', details: {} })
    const user = userEvent.setup()
    await renderCard('shiftmanager')
    await user.click(screen.getByRole('button', { name: groupTestLabel('integrations.connection.companyApiTitle') }))
    const matches = await screen.findAllByText(t('integrations.connection.testOk', { name: 'Bureau Z' }))
    expect(matches.length).toBeGreaterThan(0)
    expect(mockTest).toHaveBeenCalledWith('shiftmanager', 'company_api')
  })
})

// SM-SYNC-STAMP-1: the line reads `active` + `last_synced_at` from the card's own settings GET
// (the connection row); no dashboard lookup is made from this screen.
describe('Shiftmanager sync status line (ONIX G-012)', () => {
  it('saved connection and no sync yet: shows "not active yet" from the settings GET', async () => {
    mockGet.mockResolvedValue({ two_way: true, base_url: 'https://sm.example', has_api_key: true, connected_as: null, active: false, last_synced_at: null })
    await renderCard('shiftmanager')
    expect(screen.getByText(t('integrations.connection.notActiveYet'))).toBeInTheDocument()
    expect(mockGet).toHaveBeenCalledTimes(1)
    expect(mockGet).toHaveBeenCalledWith('shiftmanager')
  })

  it('active connection with a sync timestamp: shows the formatted time instead', async () => {
    mockGet.mockResolvedValue({ two_way: true, base_url: 'https://sm.example', has_api_key: true, connected_as: 'Bureau X', active: true, last_synced_at: '2026-10-09T12:30:00' })
    await renderCard('shiftmanager')
    expect(screen.queryByText(t('integrations.connection.notActiveYet'))).not.toBeInTheDocument()
    expect(screen.getByText(/09-10-2026 12:30/)).toBeInTheDocument()
  })

  it('inactive connection with an old stamp keeps "not active yet" (the dashboard lists active rows only)', async () => {
    mockGet.mockResolvedValue({ two_way: true, base_url: 'https://sm.example', has_api_key: true, connected_as: 'Bureau X', active: false, last_synced_at: '2026-10-09T12:30:00' })
    await renderCard('shiftmanager')
    expect(screen.getByText(t('integrations.connection.notActiveYet'))).toBeInTheDocument()
    expect(screen.queryByText(/09-10-2026/)).not.toBeInTheDocument()
  })

  it('helloflex renders neither line', async () => {
    mockGet.mockResolvedValue({ two_way: false, environment: 'uat', client_id: 'c', has_client_secret: true, connected_as: 'X' })
    await renderCard('helloflex')
    expect(screen.queryByText(t('integrations.connection.notActiveYet'))).not.toBeInTheDocument()
    expect(screen.queryByText(/09-10-2026/)).not.toBeInTheDocument()
  })
})

// HF-CONNECTION-STATUS-1: shared health badge, honest Test, GUID check, refresh after save/test.
describe('connection health and honest test', () => {
  // Both connectors mount the same badge.
  it('mounts the health badge for helloflex and shiftmanager', async () => {
    mockGet.mockResolvedValue({ two_way: false, environment: 'uat', client_id: '', has_client_secret: false, connected_as: null })
    await renderCard('helloflex')
    expect(screen.getByTestId('integration-health')).toBeInTheDocument()
  })

  it('mounts the health badge for shiftmanager', async () => {
    mockGet.mockResolvedValue({ two_way: true, has_api_key: false, connected_as: null })
    await renderCard('shiftmanager')
    expect(screen.getByTestId('integration-health')).toBeInTheDocument()
  })

  // A dirty form disables Test and says why; the test posts nothing.
  it('disables Test while dirty with the save-first caption', async () => {
    mockGet.mockResolvedValue({ two_way: false, environment: 'uat', client_id: '', has_client_secret: false, connected_as: null })
    await renderCard('helloflex')
    await userEvent.type(screen.getByLabelText(t('integrations.connection.clientId')), 'x')
    expect(screen.getByRole('button', { name: t('integrations.connection.test') })).toBeDisabled()
    expect(screen.getByText(t('integrations.connection.saveBeforeTest'))).toBeInTheDocument()
    expect(mockTest).not.toHaveBeenCalled()
  })

  // A non-GUID client id blocks Save; a valid one enables it and the PUT carries it.
  it('blocks Save on an invalid GUID and refreshes health after save', async () => {
    mockGet.mockResolvedValue({ two_way: false, environment: 'uat', client_id: '', has_client_secret: false, connected_as: null })
    await renderCard('helloflex')
    const input = screen.getByLabelText(t('integrations.connection.clientId'))
    await userEvent.type(input, 'not-a-guid')
    expect(screen.getByText(t('integrations.connection.clientIdInvalid'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('common.save') })).toBeDisabled()
    const guid = '123e4567-e89b-12d3-a456-426614174000'
    await userEvent.clear(input)
    await userEvent.type(input, guid)
    mockPut.mockResolvedValue({ two_way: false, environment: 'uat', client_id: guid, has_client_secret: false, connected_as: null })
    await userEvent.click(screen.getByRole('button', { name: t('common.save') }))
    await waitFor(() => expect(mockPut).toHaveBeenCalledWith('helloflex', expect.objectContaining({ client_id: guid })))
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled())
  })

  // F4: the two-value environment picker has no clear button while a value is set.
  it('shows no clear button on the environment picker', async () => {
    mockGet.mockResolvedValue({ two_way: false, environment: 'uat', client_id: '', has_client_secret: false, connected_as: null })
    await renderCard('helloflex')
    expect(screen.queryByRole('button', { name: i18n.t('clear', { ns: 'common' }) })).not.toBeInTheDocument()
  })

  // F10: hints and notices are linked to their inputs through aria-describedby.
  it('links the secret state line and the client-id notice to their inputs', async () => {
    mockGet.mockResolvedValue({ two_way: false, environment: 'uat', client_id: '', has_client_secret: true, connected_as: null })
    await renderCard('helloflex')
    const secret = screen.getByLabelText(t('integrations.connection.clientSecret'))
    expect(document.getElementById(secret.getAttribute('aria-describedby') ?? '')).toHaveTextContent(t('integrations.connection.secretSet'))
    const input = screen.getByLabelText(t('integrations.connection.clientId'))
    await userEvent.type(input, 'not-a-guid')
    expect(document.getElementById(input.getAttribute('aria-describedby') ?? '')).toHaveTextContent(t('integrations.connection.clientIdInvalid'))
  })

  it('links the subdomain hint to the subdomain input', async () => {
    mockGet.mockResolvedValue({ two_way: true, subdomain: 'yesway', base_url: null, has_api_key: true, company: null, has_auth_token: false, active: true, last_synced_at: null })
    await renderCard('shiftmanager')
    const input = screen.getByLabelText(t('integrations.connection.subdomain'))
    expect(document.getElementById(input.getAttribute('aria-describedby') ?? '')).toHaveTextContent(t('integrations.connection.subdomainHint'))
  })

  // Running the test refreshes the stored health.
  it('refreshes health after a test', async () => {
    mockGet.mockResolvedValue({ two_way: false, environment: 'uat', client_id: '', has_client_secret: true, connected_as: null })
    mockTest.mockResolvedValue({ ok: true, connected_as: 'X' })
    await renderCard('helloflex')
    await userEvent.click(screen.getByRole('button', { name: t('integrations.connection.test') }))
    await waitFor(() => expect(mockTest).toHaveBeenCalledWith('helloflex'))
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled())
  })
})
