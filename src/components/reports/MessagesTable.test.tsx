/**
 * MessagesTable, WORKFLOW-NAME-RAW-SCREENS-FE-1: the workflow cell and the workflow filter option label show the seeded
 * workflow name in the user language (messages carry no template_key, so the name itself resolves); the raw stored name
 * stays the filter value and a tenant-named workflow stays as typed.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '@/i18n'
import MessagesTable from './MessagesTable'
import type { MessageRow } from '@/types/reports'

const rows: MessageRow[] = [
  { id: 'm1', channel: 'email', status: 'sent', subject: 'Welkom', workflow_name: 'Vacancy leads count', recipient_name: 'A. Jansen', sent_at: '2026-07-01T10:00:00Z' },
  { id: 'm2', channel: 'whatsapp', status: 'sent', subject: 'Hoi', workflow_name: 'Onze eigen flow', recipient_name: 'B. de Vries', sent_at: '2026-07-02T10:00:00Z' },
]
vi.mock('./useReportList', () => ({ useReportList: () => ({ rows, loading: false, error: false }) }))
const registerFilters = vi.fn()
vi.mock('@/context/RightPanelContext', () => ({ useRightPanel: () => ({ registerFilters, unregisterFilters: vi.fn() }) }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, hasPermission: () => true, isSuperAdmin: () => false }) }))
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...actual, default: { get: vi.fn().mockRejectedValue(new Error('offline')), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }
})

describe('MessagesTable · seeded workflow names (WORKFLOW-NAME-RAW-SCREENS-FE-1)', () => {
  it('renders the Dutch seed name for an English-stored workflow, keeps a tenant name raw, and translates only the filter option label', async () => {
    render(<MessagesTable />)
    expect(await screen.findByText(i18n.t('common:lookupSeeds.workflowNames.vacancyLeadsCount'))).toBeInTheDocument()
    expect(screen.queryByText('Vacancy leads count')).not.toBeInTheDocument()
    expect(screen.getByText('Onze eigen flow')).toBeInTheDocument()
    const groups = registerFilters.mock.calls.at(-1)?.[1] as Array<{ key: string; options?: Array<{ value: string; label: string }> }>
    const group = groups.find(g => g.key === 'workflow')
    expect(group?.options?.map(o => [o.value, o.label])).toEqual([['Onze eigen flow', 'Onze eigen flow'], ['Vacancy leads count', i18n.t('common:lookupSeeds.workflowNames.vacancyLeadsCount')]])
  })
})

// WORKFLOW-DISPLAY-NAME-HELPER-FE-1: the free-text search matches the translated workflow name the user reads, next to the
// raw stored fields; a query that matches neither empties the list.
describe('MessagesTable · search on the shown workflow name', () => {
  it('finds a row by the translated seed name and finds nothing for an unknown query', async () => {
    const user = userEvent.setup()
    render(<MessagesTable />)
    const seedName = i18n.t('common:lookupSeeds.workflowNames.vacancyLeadsCount')
    await screen.findByText(seedName)
    const search = screen.getByRole('textbox', { name: i18n.t('reports:messages.search') })
    await user.type(search, seedName.slice(0, 8))
    expect(screen.getByText(seedName)).toBeInTheDocument()
    expect(screen.queryByText('Onze eigen flow')).not.toBeInTheDocument()
    await user.clear(search)
    await user.type(search, 'zzqq-nothing')
    expect(screen.queryByText(seedName)).not.toBeInTheDocument()
    expect(screen.queryByText('Onze eigen flow')).not.toBeInTheDocument()
  })
})
