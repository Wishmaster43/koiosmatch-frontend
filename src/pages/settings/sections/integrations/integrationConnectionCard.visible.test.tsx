/**
 * integrationConnectionCard · SM-CARD-VISIBLE-1 + SECRET-REVEAL-1 (batch Y, Danny 03-12): the persisted
 * per-block test results and stamps the settings GET carries, the masked hint face and the eye that reveals
 * a stored secret through its own audited route. Split from integrationConnectionCard.credentials.test.tsx
 * (size discipline); the card's save/test idiom is covered there and in integrationConnectionCard.test.tsx.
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
  revealIntegrationSecret,
} from './integrationsApi'

// The health hook is mocked: no QueryClient; refresh itself is asserted in the credentials suite.
const mockRefresh = vi.fn()
// SECRET-REVEAL-1: the write permission decides the eye; read lazily by the mocked hook, flipped per test.
let mockCanUpdate = false
// The webhook block owns its own query and permission gate (covered in IntegrationWebhookBlock.test).
vi.mock('./useHelloflexWebhook', () => ({ useHelloflexWebhook: () => ({ status: null, isLoading: false, register: () => {}, unregister: () => {}, busy: false }) }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => mockCanUpdate }) }))
vi.mock('./useIntegrationHealth', () => ({
  useIntegrationHealth: () => ({ health: { state: 'unknown', errorCode: null, errorMessage: null, checkedAt: null }, refresh: mockRefresh }),
}))
// The activity block has its own suite; here only the host's connector gate matters.
vi.mock('./HelloflexActivityCard', () => ({ default: () => <div data-testid="helloflex-activity-card" /> }))
vi.mock('./integrationsApi', () => ({
  getIntegrationSettings: vi.fn(),
  putIntegrationSettings: vi.fn(),
  testIntegration: vi.fn(),
  revealIntegrationSecret: vi.fn(),
}))

const t = (key: string, opts?: Record<string, unknown>) => i18n.t(key, { ns: 'settings', ...opts })
const mockGet = getIntegrationSettings as unknown as ReturnType<typeof vi.fn>
const mockPut = putIntegrationSettings as unknown as ReturnType<typeof vi.fn>
const mockTest = testIntegration as unknown as ReturnType<typeof vi.fn>
const mockRevealSecret = revealIntegrationSecret as unknown as ReturnType<typeof vi.fn>
// SM-TEST-PER-BLOCK-1: one test button per credential group, named after the group.
const groupTestLabel = (titleKey: string) => t('integrations.connection.testGroup', { group: t(titleKey) })

afterEach(() => { vi.clearAllMocks(); mockCanUpdate = false })

// Waits out the load-once effect and returns once the title has rendered.
async function renderCard(connector: 'shiftmanager' | 'helloflex' | 'werkzoeken') {
  render(<IntegrationConnectionCard connector={connector} />)
  await screen.findByText(t('integrations.connection.title'))
}

// SM-CARD-VISIBLE-1 + SECRET-REVEAL-1 (Danny 03-12, batch Y): the server's persisted per-block test results and stamps,
// the masked hint face and the eye that reveals a stored secret through its own audited route.
describe('SM-CARD-VISIBLE-1 persisted tests and SECRET-REVEAL-1 eye', () => {
  const TESTS = {
    token_api: { tested_at: '2026-12-03T15:32:00Z', ok: true, reason_code: null, connected_as: 'Bureau X' },
    company_api: { tested_at: '2026-12-03T15:33:00Z', ok: false, reason_code: 'auth_failed', connected_as: null },
  }
  // The batch Y GET shape: hints for a writer (null under twelve characters) and the persisted `tests` per block.
  const GET_Y = {
    two_way: true, subdomain: 'yesway', base_url: null, has_api_key: true, api_key_hint: '7f3a',
    company: 'yesway-nl', has_auth_token: true, auth_token_hint: null, connected_as: null, tests: TESTS,
  }
  const stampRe = new RegExp(t('integrations.connection.testedAt', { date: 'X' }).replace('X', '\\d{2}-\\d{2}-\\d{4} \\d{2}:\\d{2}'))
  const revealName = () => t('integrations.connection.secret.reveal')

  it('paints each block its persisted result and stamp from the settings GET, without a click', async () => {
    mockGet.mockResolvedValue(GET_Y)
    await renderCard('shiftmanager')
    expect(screen.getAllByText(t('integrations.connection.testOk', { name: 'Bureau X' })).length).toBeGreaterThan(0)
    expect(screen.getByText(t('integrations.reason.auth_failed'))).toBeInTheDocument()
    expect(screen.getAllByText(stampRe)).toHaveLength(2)
    expect(mockTest).not.toHaveBeenCalled()
  })

  it('a GET without persisted tests paints no result line and no stamp', async () => {
    mockGet.mockResolvedValue({ ...GET_Y, tests: { token_api: null, company_api: null } })
    await renderCard('shiftmanager')
    expect(screen.queryByText(stampRe)).toBeNull()
    expect(screen.queryByText(t('integrations.reason.auth_failed'))).toBeNull()
  })

  // REQUEST-ASSERT-1: after a probe the card refetches the settings GET once and paints the server's stamps.
  it('after a block test the settings GET is refetched and the server stamps replace the client one', async () => {
    mockGet.mockResolvedValueOnce({ ...GET_Y, tests: { token_api: null, company_api: null } })
    mockGet.mockResolvedValueOnce(GET_Y)
    mockTest.mockResolvedValue({ ok: true, connected_as: 'Bureau X', details: {} })
    const user = userEvent.setup()
    await renderCard('shiftmanager')
    expect(screen.queryByText(stampRe)).toBeNull()
    await user.click(screen.getByRole('button', { name: groupTestLabel('integrations.connection.tokenApiTitle') }))
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2))
    expect(mockGet).toHaveBeenLastCalledWith('shiftmanager')
    // Both blocks now carry the server's record: the tested token block and the company block the GET carries too.
    expect(await screen.findAllByText(stampRe)).toHaveLength(2)
    expect(screen.getByText(t('integrations.reason.auth_failed'))).toBeInTheDocument()
    // Save stays disabled: the patched `tests` never makes the form dirty.
    expect(screen.getByRole('button', { name: t('common.save') })).toBeDisabled()
  })

  it('shows the masked hint face and the eye for a writer, reveals through the adapter and hides again', async () => {
    mockCanUpdate = true
    mockGet.mockResolvedValue(GET_Y)
    mockRevealSecret.mockResolvedValue('sm-api-key-00007f3a')
    const user = userEvent.setup()
    await renderCard('shiftmanager')
    // The api_key face carries the last four; the auth_token hint is null, so its face is the plain mask.
    expect(screen.getByText(t('integrations.connection.secret.masked', { last4: '7f3a' }))).toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.secret.maskedPlain'))).toBeInTheDocument()
    const eyes = screen.getAllByRole('button', { name: revealName() })
    expect(eyes).toHaveLength(2)
    await user.click(eyes[0])
    // REQUEST-ASSERT-1: exactly one reveal, for this connector and this field.
    expect(mockRevealSecret).toHaveBeenCalledTimes(1)
    expect(mockRevealSecret).toHaveBeenCalledWith('shiftmanager', 'api_key')
    expect(await screen.findByText('sm-api-key-00007f3a')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t('integrations.connection.secret.hide') }))
    expect(screen.queryByText('sm-api-key-00007f3a')).toBeNull()
    expect(screen.getByText(t('integrations.connection.secret.masked', { last4: '7f3a' }))).toBeInTheDocument()
  })

  it('shows no eye without the write permission, and none when the GET carries no hint key (older server)', async () => {
    mockGet.mockResolvedValue(GET_Y)
    await renderCard('shiftmanager')
    expect(screen.queryByRole('button', { name: revealName() })).toBeNull()
    expect(screen.queryByText(t('integrations.connection.secret.masked', { last4: '7f3a' }))).toBeNull()
    cleanup()
    mockCanUpdate = true
    mockGet.mockResolvedValue({ two_way: true, subdomain: 'yesway', base_url: null, has_api_key: true, company: 'yesway-nl', has_auth_token: true, connected_as: null })
    await renderCard('shiftmanager')
    expect(screen.queryByRole('button', { name: revealName() })).toBeNull()
    expect(screen.queryByText(t('integrations.connection.secret.maskedPlain'))).toBeNull()
  })

  it('a refused reveal renders the FE sentence under the face, never the server text', async () => {
    mockCanUpdate = true
    mockGet.mockResolvedValue(GET_Y)
    mockRevealSecret.mockRejectedValue({ response: { status: 404, data: { code: 'secret_not_found', message: 'server text' } } })
    const user = userEvent.setup()
    await renderCard('shiftmanager')
    await user.click(screen.getAllByRole('button', { name: revealName() })[0])
    expect(await screen.findByText(t('integrations.connection.secret.empty'))).toBeInTheDocument()
    expect(screen.queryByText('server text')).toBeNull()
  })

  it('the save body never carries the hints or the tests', async () => {
    mockGet.mockResolvedValue(GET_Y)
    mockPut.mockResolvedValue({ ...GET_Y, subdomain: 'yesway2' })
    const user = userEvent.setup()
    await renderCard('shiftmanager')
    const subdomainInput = screen.getByLabelText(t('integrations.connection.subdomain'))
    await user.clear(subdomainInput)
    await user.type(subdomainInput, 'yesway2')
    await user.click(screen.getByRole('button', { name: t('common.save') }))
    await waitFor(() => expect(mockPut).toHaveBeenCalledTimes(1))
    const body = mockPut.mock.calls[0][1] as Record<string, unknown>
    expect(body.subdomain).toBe('yesway2')
    for (const key of ['api_key_hint', 'auth_token_hint', 'client_secret_hint', 'tests']) expect(body).not.toHaveProperty(key)
  })
})
