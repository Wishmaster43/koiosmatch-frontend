/**
 * StatusListEditor — view-only mode (LOOKUP-EDITORS-READONLY-1): a user without the
 * write right sees every write control disabled with the reason, no drag, static marks.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import i18n from '@/i18n'
import apiClient from '@/lib/api'
import StatusListEditor from './StatusListEditor'
import { type } from './StatusListEditor.testKit'

let mockCanWrite = false
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => mockCanWrite }) }))
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual('@/lib/api')
  return { ...actual, default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }
})
vi.mock('@/lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }))

const api = apiClient as unknown as { get: ReturnType<typeof vi.fn>; put: ReturnType<typeof vi.fn> }
const st = (key: string) => i18n.t(key, { ns: 'settings' })

afterEach(() => { vi.clearAllMocks() })

const renderList = () => render(<StatusListEditor title="T" subtitle="" endpoint="/jargon" addLabel="Add" showRank
  defaultField={{ key: 'is_default' }} />)

describe('StatusListEditor view-only', () => {
  it('disables add, edit, delete, default and rank with the reason, shows the notice and no drag handle', async () => {
    mockCanWrite = false
    api.get.mockResolvedValue({ data: [type({ id: 'a', name: 'Alpha', is_default: true })] })
    renderList()
    await screen.findByText('Alpha')
    expect(screen.getByText(st('statusList.viewOnlyNotice'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Add/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Add/ })).toHaveAttribute('title', st('statusList.noWriteRight'))
    const edit = screen.getByRole('button', { name: st('statusList.edit') })
    expect(edit).toBeDisabled()
    expect(edit).toHaveAttribute('title', st('statusList.noWriteRight'))
    const reason = st('statusList.noWriteRight')
    const del = screen.getByRole('button', { name: i18n.t('common:delete') })
    const def = screen.getByRole('button', { name: st('common.default') })
    const rank = screen.getByRole('spinbutton')
    for (const el of [del, def, rank]) {
      expect(el).toBeDisabled()
      expect(el).toHaveAttribute('title', reason)
      expect(el).toHaveAttribute('aria-description', reason)
    }
    expect(edit).toHaveAttribute('aria-description', reason)
    expect(document.querySelector('[draggable="true"]')).toBeNull()
  })

  it('opens no picker when a mark is clicked and sends no write', async () => {
    mockCanWrite = false
    api.get.mockResolvedValue({ data: [type({ id: 'a', name: 'Alpha' })] })
    renderList()
    await screen.findByText('Alpha')
    const mark = screen.getByRole('button', { name: 'Alpha' })
    fireEvent.click(mark)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('menu')).toBeNull()
    expect(api.put).not.toHaveBeenCalled()
  })

  it('keeps every control live and shows no notice with the write right', async () => {
    mockCanWrite = true
    api.get.mockResolvedValue({ data: [type({ id: 'a', name: 'Alpha' })] })
    renderList()
    await screen.findByText('Alpha')
    expect(screen.queryByText(st('statusList.viewOnlyNotice'))).toBeNull()
    expect(screen.getByRole('button', { name: /Add/ })).not.toBeDisabled()
    expect(screen.getByRole('button', { name: st('statusList.edit') })).not.toBeDisabled()
    expect(document.querySelector('[draggable="true"]')).not.toBeNull()
  })
})
