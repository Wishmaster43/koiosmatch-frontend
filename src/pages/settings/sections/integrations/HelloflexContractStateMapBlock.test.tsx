/**
 * HelloflexContractStateMapBlock (HF-CONTRACT-STATE-MAP-SCREEN-1) — asserts the seam
 * (GET /settings through the shared loader, REQUEST-ASSERT-1), the rows the served map
 * yields (sorted, translated through the candidates contractStatus keys, raw when unknown),
 * the empty line and the shared failed-load banner with its retry. Keys are read through
 * i18n.t (KEY-ECHO-TEST-1). Each case runs under its own tenant id so the module-level
 * settings cache starts empty (the useAllSettings idiom).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '@/i18n'
import api, { getActiveTenantId } from '@/lib/api'
import HelloflexContractStateMapBlock from './HelloflexContractStateMapBlock'
import { toContractStateRows, CONTRACT_STATE_MAP_KEY } from './contractStateMap'

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...actual, default: { get: vi.fn(), post: vi.fn() }, getActiveTenantId: vi.fn(() => null) }
})

const mockedGet = vi.mocked(api.get)
const mockedTenant = vi.mocked(getActiveTenantId)
const ts = (key: string) => i18n.t(key, { ns: 'settings' })
const tc = (key: string) => i18n.t(key, { ns: 'candidates' })

let tenantSeq = 0
// A fresh tenant id per case keeps the shared settings cache slot empty for that case.
beforeEach(() => { tenantSeq += 1; mockedTenant.mockReturnValue(`hf-state-map-${tenantSeq}`) })
afterEach(() => { vi.clearAllMocks() })

// Body rows (the header row excluded), as [state id, status label] pairs.
function bodyRows() {
  const [, ...rows] = screen.getAllByRole('row')
  return rows.map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))
}

describe('toContractStateRows', () => {
  it('reads an object map into numerically sorted rows and skips non-string values', () => {
    expect(toContractStateRows({ '111': 'rejected', '110': 'sent', '9': 'signed', '200': 7, '201': '' }))
      .toEqual([{ stateId: '9', status: 'signed' }, { stateId: '110', status: 'sent' }, { stateId: '111', status: 'rejected' }])
  })

  it('reads anything that is not an object as no rows', () => {
    expect(toContractStateRows(null)).toEqual([])
    expect(toContractStateRows('{"110":"sent"}')).toEqual([])
    expect(toContractStateRows(['sent'])).toEqual([])
  })
})

describe('HelloflexContractStateMapBlock', () => {
  it('GETs /settings and renders one row per mapped state id, sorted, with the translated Koios status', async () => {
    mockedGet.mockResolvedValue({ data: { [CONTRACT_STATE_MAP_KEY]: JSON.stringify({ '111': 'rejected', '110': 'sent' }) } })
    render(<HelloflexContractStateMapBlock />)
    expect(await screen.findByText(ts('helloflexContractStateMap.title'))).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(3))
    expect(mockedGet).toHaveBeenCalledWith('/settings')
    expect(bodyRows()).toEqual([
      ['110', tc('matchesView.contractStatus.sent')],
      ['111', tc('matchesView.contractStatus.rejected')],
    ])
    expect(screen.getByText(ts('helloflexContractStateMap.colState'))).toBeInTheDocument()
    expect(screen.getByText(ts('helloflexContractStateMap.unmappedNote'))).toBeInTheDocument()
  })

  it('renders an object-valued map and shows an unknown status word as the server sent it', async () => {
    mockedGet.mockResolvedValue({ data: { [CONTRACT_STATE_MAP_KEY]: { '200': 'some_new_state' } } })
    render(<HelloflexContractStateMapBlock />)
    await waitFor(() => expect(bodyRows()).toEqual([['200', 'some_new_state']]))
  })

  it('shows the empty line when the map is absent, and never a table', async () => {
    mockedGet.mockResolvedValue({ data: { other_key: '1' } })
    render(<HelloflexContractStateMapBlock />)
    expect(await screen.findByText(ts('helloflexContractStateMap.empty'))).toBeInTheDocument()
    await waitFor(() => expect(mockedGet).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('shows the shared load banner when GET /settings fails and retries on click', async () => {
    mockedGet.mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce({ data: { [CONTRACT_STATE_MAP_KEY]: { '110': 'sent' } } })
    render(<HelloflexContractStateMapBlock />)
    expect(await screen.findByText(ts('common.loadError'))).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button'))
    await waitFor(() => expect(mockedGet).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(bodyRows()).toEqual([['110', tc('matchesView.contractStatus.sent')]]))
    expect(screen.queryByText(ts('common.loadError'))).not.toBeInTheDocument()
  })
})
