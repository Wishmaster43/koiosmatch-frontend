/**
 * IntegrationConnectionCard.test — proves the PUT/POST REQUEST shapes per
 * CLAUDE.md §13 (secret write/leave/clear, two_way round-trip), the per-
 * connector field spec, the ok:false test-failure render (TEST-200-1) and the success render.
 * './integrationsApi' is mocked (not axios) — the component talks to that
 * module directly.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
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
let mockWebhook: unknown = null
// The webhook block owns its own query and permission gate (covered in IntegrationWebhookBlock.test).
vi.mock('./useHelloflexWebhook', () => ({ useHelloflexWebhook: () => ({ status: null, isLoading: false, register: () => {}, unregister: () => {}, busy: false }) }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => false }) }))
vi.mock('./useIntegrationHealth', () => ({
  useIntegrationHealth: () => ({ health: { state: 'unknown', errorCode: null, errorMessage: null, checkedAt: null }, webhook: mockWebhook, refresh: mockRefresh }),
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
// Real BE GET shape for Shiftmanager (SmCredentials), neutral example values.
const SM_GET = {
  two_way: true, connected_as: 'Bureau X', subdomain: 'acme', base_url: 'https://sm.example', has_api_key: true,
  company: 'acme', has_auth_token: false, active: true, last_synced_at: null,
}
const mockTest = testIntegration as unknown as ReturnType<typeof vi.fn>
// SM-TEST-PER-BLOCK-1: the Shiftmanager card tests per credential block; the button carries the group's title.
const tokenTestLabel = () => t('integrations.connection.testGroup', { group: t('integrations.connection.tokenApiTitle') })

afterEach(() => { vi.clearAllMocks(); mockWebhook = null })

// Waits out the load-once effect and returns once the title has rendered.
async function renderCard(connector: 'shiftmanager' | 'helloflex' | 'werkzoeken') {
  render(<IntegrationConnectionCard connector={connector} />)
  await screen.findByText(t('integrations.connection.title'))
}

describe('webhook block', () => {
  // A webhook object on the row renders its line; null keeps the card unchanged.
  it('shows the webhook line when the row carries one', async () => {
    mockGet.mockResolvedValue({ two_way: false, environment: 'uat', client_id: null, has_client_secret: false, connected_as: null })
    mockWebhook = { registered: true, last_received_at: null, paused: false }
    await renderCard('helloflex')
    expect(screen.getByText(t('integrations.webhook.registered'))).toBeInTheDocument()
  })
})

describe('per-connector field spec', () => {
  // shiftmanager: two_way + base_url + api_key (secret) — no environment picker.
  it('renders the shiftmanager fields', async () => {
    mockGet.mockResolvedValue({ ...SM_GET })
    await renderCard('shiftmanager')
    expect(screen.getByDisplayValue('https://sm.example')).toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.secretSet'))).toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.connectedAs', { name: 'Bureau X' }))).toBeInTheDocument()
    expect(screen.queryByText(t('integrations.connection.environment'))).not.toBeInTheDocument()
  })

  // helloflex: environment picker + client_id + client_secret (secret); no two_way
  // switch until a push-sync exists (question 119, Danny 08-09: A).
  it('renders the helloflex fields including the environment picker, without the two-way switch', async () => {
    mockGet.mockResolvedValue({ two_way: false, environment: 'uat', client_id: 'cid-1', has_client_secret: false, connected_as: null })
    await renderCard('helloflex')
    expect(screen.getByText(t('integrations.connection.environment'))).toBeInTheDocument()
    expect(screen.queryByText(t('integrations.connection.twoWay'))).not.toBeInTheDocument()
    expect(screen.getByDisplayValue('cid-1')).toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.secretNotSet'))).toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.notConnected'))).toBeInTheDocument()
  })

  // werkzoeken: api_key (secret) only — no base_url/client_id and no two_way switch (question 119).
  it('renders the werkzoeken fields', async () => {
    mockGet.mockResolvedValue({ two_way: true, has_api_key: false, connected_as: null })
    await renderCard('werkzoeken')
    expect(screen.queryByText(t('integrations.connection.twoWay'))).not.toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.apiKey'))).toBeInTheDocument()
    expect(screen.queryByLabelText(t('integrations.connection.baseUrl'))).not.toBeInTheDocument()
  })

  // No native <select> anywhere on the card — every picker is SelectMenu (CLAUDE.md §3A).
  it('never renders a native <select>', async () => {
    mockGet.mockResolvedValue({ two_way: false, environment: 'uat', client_id: null, has_client_secret: false, connected_as: null })
    const { container } = render(<IntegrationConnectionCard connector="helloflex" />)
    await screen.findByText(t('integrations.connection.title'))
    expect(container.querySelector('select')).toBeNull()
  })
})

describe('save request body', () => {
  // Untouched secret: the PUT body carries no api_key field at all.
  it('omits the secret field when untouched', async () => {
    mockGet.mockResolvedValue({ ...SM_GET })
    mockPut.mockResolvedValue({ ...SM_GET, two_way: false })
    const user = userEvent.setup()
    await renderCard('shiftmanager')

    // Flip two_way so the form is dirty without touching the secret field.
    await user.click(screen.getByRole('switch'))
    await user.click(screen.getByRole('button', { name: t('common.save') }))

    await waitFor(() => expect(mockPut).toHaveBeenCalled())
    const [connectorArg, body] = mockPut.mock.calls[0]
    expect(connectorArg).toBe('shiftmanager')
    expect(body).not.toHaveProperty('api_key')
    expect(body.two_way).toBe(false)
  })

  // Typed secret: the PUT body carries the new value verbatim.
  it('sends the typed value when the secret is edited', async () => {
    mockGet.mockResolvedValue({ ...SM_GET })
    mockPut.mockResolvedValue({ ...SM_GET })
    const user = userEvent.setup()
    await renderCard('shiftmanager')

    const secretInput = screen.getByLabelText(t('integrations.connection.apiKey'))
    await user.type(secretInput, 'new-secret-value')
    await user.click(screen.getByRole('button', { name: t('common.save') }))

    await waitFor(() => expect(mockPut).toHaveBeenCalled())
    const [, body] = mockPut.mock.calls[0]
    expect(body.api_key).toBe('new-secret-value')
  })

  // Explicit clear: the PUT body carries null, never absence or an empty string.
  it('sends null when the secret is explicitly cleared', async () => {
    mockGet.mockResolvedValue({ ...SM_GET })
    mockPut.mockResolvedValue({ ...SM_GET, has_api_key: false })
    const user = userEvent.setup()
    await renderCard('shiftmanager')

    await user.click(screen.getByRole('button', { name: t('integrations.connection.clearSecret') }))
    await user.click(screen.getByRole('button', { name: t('common.save') }))

    await waitFor(() => expect(mockPut).toHaveBeenCalled())
    const [, body] = mockPut.mock.calls[0]
    expect(body.api_key).toBeNull()
  })
})

describe('test connection', () => {
  // Success: renders the connected-as message with the server's name.
  it('shows testOk with the connected name on success', async () => {
    mockGet.mockResolvedValue({ ...SM_GET, base_url: null, has_api_key: false, connected_as: null })
    mockTest.mockResolvedValue({ ok: true, connected_as: 'Bureau Y', details: {} })
    const user = userEvent.setup()
    await renderCard('shiftmanager')

    await user.click(screen.getByRole('button', { name: tokenTestLabel() }))
    const matches = await screen.findAllByText(t('integrations.connection.testOk', { name: 'Bureau Y' }))
    expect(matches.length).toBeGreaterThan(0)
    // REQUEST-ASSERT-1: the token button asks the adapter for exactly that block.
    expect(mockTest).toHaveBeenCalledWith('shiftmanager', 'token_api')
  })

  // TEST-200-1: a failed probe is a 200 whose body says ok:false; the block line reads reason, message and correlation id.
  it('shows the reason, message and correlation id on a 200 ok:false answer', async () => {
    mockGet.mockResolvedValue({ ...SM_GET, base_url: null, has_api_key: false, connected_as: null })
    mockTest.mockResolvedValue({ ok: false, reason_code: 'auth_failed', message: 'Invalid API key.', correlation_id: 'corr-123' })
    const user = userEvent.setup()
    await renderCard('shiftmanager')

    await user.click(screen.getByRole('button', { name: tokenTestLabel() }))
    // The block line reads "<reason>: <server message>" through one ICU key, under the group it belongs to.
    await screen.findByText(t('integrations.connection.testFailedDetail', { reason: t('integrations.reason.auth_failed'), message: 'Invalid API key.' }))
    expect(screen.getByText(t('integrations.connection.correlation', { id: 'corr-123' }))).toBeInTheDocument()
  })
})

describe('states', () => {
  // Load error renders the error message and a retry button, never a blank screen.
  it('renders a load error whose retry button is NAMED retry and really refetches', async () => {
    mockGet.mockRejectedValueOnce(new Error('network'))
    mockGet.mockResolvedValueOnce({ ...SM_GET, base_url: null, has_api_key: false, connected_as: null })
    render(<IntegrationConnectionCard connector="shiftmanager" />)
    await screen.findByText(t('integrations.connection.loadError'))

    const retryLabel = i18n.t('error.retry', { ns: 'common' }) as string
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: retryLabel }))
    // The retry runs through the SAME guarded effect (loadTick), so a second GET fires.
    await screen.findByText(t('integrations.connection.title'))
    expect(mockGet).toHaveBeenCalledTimes(2)
  })

  // Regression (verify finding): the PUT body never carries server-derived fields.
  it('save body carries only writable keys — never has_* or connected_as', async () => {
    mockGet.mockResolvedValue({ ...SM_GET })
    mockPut.mockResolvedValue({ ...SM_GET, two_way: false })
    const user = userEvent.setup()
    await renderCard('shiftmanager')
    await user.click(screen.getByRole('switch'))
    await user.click(screen.getByRole('button', { name: t('common.save') }))
    await waitFor(() => expect(mockPut).toHaveBeenCalled())
    const [, body] = mockPut.mock.calls[0]
    // Whole body: no has_* or connected_as; base_url is unchanged, so it never rides the PUT.
    expect(body).toEqual({ two_way: false, subdomain: 'acme', company: 'acme' })
  })

  // base_url IS sent when the user actually edits it.
  it('sends base_url when it was actually edited', async () => {
    mockGet.mockResolvedValue({ ...SM_GET })
    mockPut.mockResolvedValue({ ...SM_GET, base_url: 'https://sm2.example' })
    const user = userEvent.setup()
    await renderCard('shiftmanager')
    const baseUrlInput = screen.getByDisplayValue('https://sm.example')
    await user.clear(baseUrlInput)
    await user.type(baseUrlInput, 'https://sm2.example')
    await user.click(screen.getByRole('button', { name: t('common.save') }))
    await waitFor(() => expect(mockPut).toHaveBeenCalled())
    const [, body] = mockPut.mock.calls[0]
    expect(body.base_url).toBe('https://sm2.example')
  })

  // Regression (verify finding): a successful test never makes the form dirty.
  it('a successful connection test leaves Save disabled', async () => {
    mockGet.mockResolvedValue({ ...SM_GET, base_url: null, has_api_key: false, connected_as: null })
    mockTest.mockResolvedValue({ ok: true, connected_as: 'Bureau Y', details: {} })
    const user = userEvent.setup()
    await renderCard('shiftmanager')
    await user.click(screen.getByRole('button', { name: tokenTestLabel() }))
    await screen.findAllByText(t('integrations.connection.testOk', { name: 'Bureau Y' }))
    expect(screen.getByRole('button', { name: t('common.save') })).toBeDisabled()
  })

  // Regression (verify finding): clearing a secret is a visible, undoable intent.
  it('clear shows the pending-clear line; undo restores the untouched state', async () => {
    mockGet.mockResolvedValue({ ...SM_GET, base_url: null, connected_as: null })
    const user = userEvent.setup()
    await renderCard('shiftmanager')
    await user.click(screen.getByRole('button', { name: t('integrations.connection.clearSecret') }))
    expect(screen.getByText(t('integrations.connection.secretPendingClear'))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t('integrations.connection.undoClear') }))
    expect(screen.queryByText(t('integrations.connection.secretPendingClear'))).not.toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.secretSet'))).toBeInTheDocument()
  })
})

describe('HelloFlex activity block (HF-ACTIVITY-ROWS-CARD-FE-1)', () => {
  // The block renders on the HelloFlex card only; the other connectors keep their card unchanged.
  it('renders the activity card under the helloflex connection settings', async () => {
    mockGet.mockResolvedValue({ two_way: false, environment: 'uat', client_id: null, has_client_secret: false, connected_as: null })
    await renderCard('helloflex')
    expect(screen.getByTestId('helloflex-activity-card')).toBeInTheDocument()
  })

  it('keeps the shiftmanager and werkzoeken cards free of it', async () => {
    mockGet.mockResolvedValue(SM_GET)
    await renderCard('shiftmanager')
    expect(screen.queryByTestId('helloflex-activity-card')).not.toBeInTheDocument()
    cleanup()
    mockGet.mockResolvedValue({ two_way: true, has_api_key: false, connected_as: null })
    await renderCard('werkzoeken')
    expect(screen.queryByTestId('helloflex-activity-card')).not.toBeInTheDocument()
  })
})
