/**
 * CandidateLookupsSettings delete flow (LOOKUP-LAST-ROW-SIBLINGS-1, batch V): the candidate
 * lookups delete through the shared deleteLookupRow helper, so a CODED 409 (the bureau's last
 * status / stage) toasts its translated sentence and keeps the row deletable, a CODE-LESS 409
 * flags the row in use without a toast, and any other failure toasts deleteFailed. Before this
 * change the component's own catch flagged EVERY 409 and never toasted (a silent wrong flag).
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '@/i18n'
import api from '@/lib/api'
import { CandidateStatusesSettings, FunnelStagesSettings } from './CandidateLookupsSettings'
import { st, stage } from './CandidateLookupsSettings.testKit'

const mockedApi = vi.mocked(api, true)

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual('@/lib/api')
  return { ...actual, default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }
})
vi.mock('@/lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }))

afterEach(() => vi.clearAllMocks())

// Clicks the row's delete button and the house confirm dialog's confirm button.
async function deleteFirstRow(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: st('delete', { ns: 'common' }) }))
  await user.click(await screen.findByRole('button', { name: i18n.t('confirm', { ns: 'common' }) }))
}

describe('CandidateLookupsSettings · delete through deleteLookupRow', () => {
  it('toasts the translated candidate_status_last_row sentence on a coded 409 and keeps the row deletable', async () => {
    mockedApi.get.mockResolvedValue({ data: { statuses: [{ id: 's1', value: 'available', label: 'Available', color: null, icon: null }] } })
    mockedApi.delete.mockRejectedValue({ response: { status: 409, data: { code: 'candidate_status_last_row', message: 'server sentence' } } })
    const { notifyError } = await import('@/lib/notify')
    const user = userEvent.setup()
    render(<CandidateStatusesSettings />)

    await screen.findByText('Available')
    await deleteFirstRow(user)

    // REQUEST-ASSERT-1: the per-id route of the slug, never a bulk call.
    await waitFor(() => expect(mockedApi.delete).toHaveBeenCalledWith('/settings/candidate-lookups/statuses/s1'))
    await waitFor(() => expect(notifyError).toHaveBeenCalledWith(i18n.t('errors.candidateStatusLastRow', { ns: 'common' })))
    expect(vi.mocked(notifyError).mock.calls.at(-1)?.[0]).not.toBe('server sentence')
    expect(screen.getByText('Available')).toBeInTheDocument()
    expect(screen.queryByTitle(st('lookups.inUse'))).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: st('delete', { ns: 'common' }) })).not.toBeDisabled()
  })

  it('toasts the translated application_stage_last_row sentence on the funnel stages', async () => {
    mockedApi.get.mockResolvedValue({ data: { funnel_types: [stage({ id: 'f1', label: 'Applied' })] } })
    mockedApi.delete.mockRejectedValue({ response: { status: 409, data: { code: 'application_stage_last_row', message: 'server sentence' } } })
    const { notifyError } = await import('@/lib/notify')
    const user = userEvent.setup()
    render(<FunnelStagesSettings />)

    await screen.findByText('Applied')
    await deleteFirstRow(user)

    await waitFor(() => expect(mockedApi.delete).toHaveBeenCalledWith('/settings/candidate-lookups/funnel-types/f1'))
    await waitFor(() => expect(notifyError).toHaveBeenCalledWith(i18n.t('errors.applicationStageLastRow', { ns: 'common' })))
    expect(screen.queryByTitle(st('lookups.inUse'))).not.toBeInTheDocument()
  })

  it('flags the row in use on a code-less 409 and does not toast', async () => {
    mockedApi.get.mockResolvedValue({ data: { statuses: [{ id: 's1', value: 'available', label: 'Available', color: null, icon: null }] } })
    mockedApi.delete.mockRejectedValue({ response: { status: 409, data: { message: 'in use' } } })
    const { notifyError } = await import('@/lib/notify')
    const user = userEvent.setup()
    render(<CandidateStatusesSettings />)

    await screen.findByText('Available')
    await deleteFirstRow(user)

    await waitFor(() => expect(mockedApi.delete).toHaveBeenCalledWith('/settings/candidate-lookups/statuses/s1'))
    await waitFor(() => expect(screen.getByTitle(st('lookups.inUse'))).toBeInTheDocument())
    expect(notifyError).not.toHaveBeenCalled()
    expect(screen.getByText('Available')).toBeInTheDocument()
  })

  it('toasts deleteFailed on any other failure and keeps the row', async () => {
    mockedApi.get.mockResolvedValue({ data: { statuses: [{ id: 's1', value: 'available', label: 'Available', color: null, icon: null }] } })
    mockedApi.delete.mockRejectedValue({ response: { status: 500 } })
    const { notifyError } = await import('@/lib/notify')
    const user = userEvent.setup()
    render(<CandidateStatusesSettings />)

    await screen.findByText('Available')
    await deleteFirstRow(user)

    await waitFor(() => expect(notifyError).toHaveBeenCalledWith(st('statusList.deleteFailed')))
    expect(screen.getByText('Available')).toBeInTheDocument()
    expect(screen.queryByTitle(st('lookups.inUse'))).not.toBeInTheDocument()
  })
})
