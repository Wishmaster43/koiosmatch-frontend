/** LIVE-DATA-1: a successful lookup write reloads LookupsContext and invalidates the cached consumers (request asserted first). */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '@/i18n'
import apiClient from '@/lib/api'
import StatusListEditor from './StatusListEditor'
import { CandidateStatusesSettings } from './CandidateLookupsSettings'
import { type } from './StatusListEditor.testKit'

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual('@/lib/api')
  return { ...actual, default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }
})
vi.mock('@/lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }))
const reload = vi.hoisted(() => vi.fn())
const invalidate = vi.hoisted(() => vi.fn())
vi.mock('@/context/LookupsContext', () => ({ useLookupsOptional: () => ({ reload }) }))
vi.mock('@/lib/useCachedLookup', () => ({ invalidateCachedLookup: invalidate }))

const api = apiClient as unknown as { get: ReturnType<typeof vi.fn>; put: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> }
afterEach(() => vi.clearAllMocks())

// Clicks the delete icon and the house confirm button.
async function confirmDelete(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: i18n.t('delete', { ns: 'common' }) }))
  await user.click(await screen.findByRole('button', { name: i18n.t('confirm', { ns: 'common' }) }))
}

describe('StatusListEditor refresh after write', () => {
  it('reloads and invalidates after a delete resolves', async () => {
    api.get.mockResolvedValue({ data: [type({ id: 't1', name: 'Intake' })] })
    api.delete.mockResolvedValue({ data: {} })
    const user = userEvent.setup()
    render(<StatusListEditor title="T" subtitle="" endpoint="/phases" addLabel="Add" />)
    await screen.findByText('Intake')
    await confirmDelete(user)
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/phases/t1'))
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(invalidate).toHaveBeenCalledWith('/phases')
  })
})

describe('CandidateLookupsSettings refresh after write', () => {
  it('reloads and invalidates after a delete resolves', async () => {
    api.get.mockResolvedValue({ data: { statuses: [{ id: 's1', value: 'available', label: 'Available', color: null, icon: null }] } })
    api.delete.mockResolvedValue({ data: {} })
    const user = userEvent.setup()
    render(<CandidateStatusesSettings />)
    await screen.findByText('Available')
    await confirmDelete(user)
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/settings/candidate-lookups/statuses/s1'))
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(invalidate).toHaveBeenCalledWith('/settings/candidate-lookups')
  })
})
