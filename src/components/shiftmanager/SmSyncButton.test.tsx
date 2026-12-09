/**
 * SmSyncButton (SYNC-1) — component-level states. Shiftmanager is gated off for the
 * demo tenant in this environment (module not enabled — see the SYNC-1 report), so the
 * sync flow is verified here at the component level (RTL) rather than via a live
 * Playwright probe: permission gating, single-vs-multi connection, and the
 * queued/throttled/error feedback states.
 */
import '@/i18n'
import nlShiftmanager from '@/i18n/locales/nl/shiftmanager.json'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import SmSyncButton from './SmSyncButton'

const mockUseAuth        = vi.fn()
const mockUseSmConnections = vi.fn()
const mockUseSmSync      = vi.fn()
const mockSync           = vi.fn()
const mockUseSmSyncSource = vi.fn()

vi.mock('@/context/AuthContext', () => ({ useAuth: () => mockUseAuth() }))
vi.mock('./useSmConnections', () => ({ useSmConnections: () => mockUseSmConnections() }))
vi.mock('./useSmSync', () => ({ useSmSync: () => mockUseSmSync() }))
vi.mock('./useSmLastSync', () => ({ useSmSyncSource: () => mockUseSmSyncSource() }))

beforeEach(() => {
  vi.clearAllMocks()
  mockUseAuth.mockReturnValue({ isSuperAdmin: () => true })
  mockUseSmSyncSource.mockReturnValue(null)
  mockUseSmConnections.mockReturnValue({ connections: [{ value: 'c1', label: 'demo — shiftmanager (host)' }], loading: false })
  mockUseSmSync.mockReturnValue({ syncing: false, awaitingSnapshot: false, result: null, sync: mockSync })
})

describe('SmSyncButton', () => {
  // SYNC-RETIRE-1: the emergency control is hidden for a bureau user, shown for a super admin.
  it('renders no button for a bureau user (not a super admin)', () => {
    mockUseAuth.mockReturnValue({ isSuperAdmin: () => false })
    render(<SmSyncButton />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    // The connections and sync hooks are never mounted for a bureau user (no request fires).
    expect(mockUseSmConnections).not.toHaveBeenCalled()
    expect(mockUseSmSync).not.toHaveBeenCalled()
  })

  // SM-MANUAL-SYNC-GATE-1: a bureau user needs module sm plus all three permissions.
  const bureau = (perms: string[]) => ({ isSuperAdmin: () => false, hasModule: (k: string) => k === 'sm', hasPermission: (p: string) => perms.includes(p) })

  it('renders the button for a bureau user with module sm and the three permissions', () => {
    mockUseAuth.mockReturnValue(bureau(['koios.use', 'workflows.run', 'reports.view']))
    render(<SmSyncButton />)
    expect(screen.getByRole('button')).toBeEnabled()
  })

  it('renders nothing and fires no request when workflows.run is missing', () => {
    mockUseAuth.mockReturnValue(bureau(['koios.use', 'reports.view']))
    render(<SmSyncButton />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(mockUseSmConnections).not.toHaveBeenCalled()
    expect(mockUseSmSync).not.toHaveBeenCalled()
    expect(mockSync).not.toHaveBeenCalled()
  })

  it('disables the button with the cooldown caption while next_allowed_at is ahead', () => {
    mockUseSmSyncSource.mockReturnValue({ system: 'shiftmanager', label: 'SM', next_allowed_at: new Date(Date.now() + 10 * 60_000).toISOString() })
    render(<SmSyncButton />)
    expect(screen.getByRole('button')).toBeDisabled()
    fireEvent.click(screen.getByRole('button'))
    expect(mockSync).not.toHaveBeenCalled()
    // The nl copy up to its {{time}} placeholder, read from the locale file.
    expect(screen.getByText(nlShiftmanager.charts.sync.cooldownUntil.split('{{')[0].trim(), { exact: false })).toBeInTheDocument()
  })

  it('enables the button when next_allowed_at is in the past', () => {
    mockUseSmSyncSource.mockReturnValue({ system: 'shiftmanager', label: 'SM', next_allowed_at: new Date(Date.now() - 60_000).toISOString() })
    render(<SmSyncButton />)
    expect(screen.getByRole('button')).toBeEnabled()
  })

  it('shows the cooldown-hit caption for a cooldown result', () => {
    mockUseSmSync.mockReturnValue({ syncing: false, awaitingSnapshot: false, result: { kind: 'cooldown', nextAllowedAt: '2026-12-10T10:00:00+01:00' }, sync: mockSync })
    render(<SmSyncButton />)
    expect(screen.getByText(/10-12-2026/)).toBeInTheDocument()
  })

  it('renders the button for a super admin', () => {
    render(<SmSyncButton />)
    expect(screen.getByRole('button')).toBeEnabled()
  })

  it('disables the button when there is no active Shiftmanager connection', () => {
    mockUseSmConnections.mockReturnValue({ connections: [], loading: false })
    render(<SmSyncButton />)
    expect(screen.getByRole('button')).toBeDisabled()
  })

  it('syncs the single connection directly on click — no picker shown', () => {
    render(<SmSyncButton />)
    fireEvent.click(screen.getByRole('button'))
    // The hook owns the POST /sm_reports/sync request; assert the call it receives.
    expect(mockSync).toHaveBeenCalledTimes(1)
    expect(mockSync).toHaveBeenCalledWith('c1')
  })

  it('opens a picker instead of firing directly when several connections exist', () => {
    mockUseSmConnections.mockReturnValue({
      connections: [
        { value: 'c1', label: 'demo — shiftmanager (host-1)' },
        { value: 'c2', label: 'demo — shiftmanager (host-2)' },
      ],
      loading: false,
    })
    render(<SmSyncButton />)
    fireEvent.click(screen.getByRole('button'))
    expect(mockSync).not.toHaveBeenCalled()
    expect(screen.getByText(nlShiftmanager.charts.sync.choose)).toBeInTheDocument()
  })

  it('shows the queued feedback after a successful sync', () => {
    mockUseSmSync.mockReturnValue({ syncing: false, result: { kind: 'queued' }, sync: mockSync })
    render(<SmSyncButton />)
    expect(screen.getByText(nlShiftmanager.charts.sync.started)).toBeInTheDocument()
  })

  it('shows the throttle feedback with the retry delay', () => {
    mockUseSmSync.mockReturnValue({ syncing: false, result: { kind: 'throttled', retryAfter: 42 }, sync: mockSync })
    render(<SmSyncButton />)
    expect(screen.getByText(/42/)).toBeInTheDocument()
  })

  it('shows the error feedback', () => {
    mockUseSmSync.mockReturnValue({ syncing: false, awaitingSnapshot: false, result: { kind: 'error', reason: 'failed' }, sync: mockSync })
    render(<SmSyncButton />)
    // The real nl copy of the failure label, read from the locale file (never a Dutch literal in a test).
    expect(screen.getByText(nlShiftmanager.charts.sync.failed)).toBeInTheDocument()
  })

  // N007-POINT3-FIX-1: the button stays disabled with a "done" label while the
  // queued sync is still awaiting its landed snapshot — a repeat click must not
  // call sync() again.
  it('stays disabled with the "sync started" label while awaiting the snapshot, and a repeat click does not re-fire sync', () => {
    mockUseSmSync.mockReturnValue({ syncing: false, awaitingSnapshot: true, result: { kind: 'queued' }, sync: mockSync })
    render(<SmSyncButton />)
    const button = screen.getByRole('button')
    expect(button).toBeDisabled()
    expect(screen.getByText(nlShiftmanager.charts.sync.awaiting)).toBeInTheDocument()
    fireEvent.click(button)
    expect(mockSync).not.toHaveBeenCalled()
  })

  // #109: the feedback chip rides the Caption atom with the -text ink twins, no own font size.
  it.each([
    [{ kind: 'queued' }, nlShiftmanager.charts.sync.started, 'var(--color-info-text)'],
    [{ kind: 'throttled', retryAfter: 42 }, /42/, 'var(--color-warning-text)'],
    [{ kind: 'error', reason: 'unknownConnection' }, nlShiftmanager.charts.sync.unknownConnection, 'var(--color-danger-text)'],
  ])('renders %j feedback in the Caption atom with its ink twin', (result, text, ink) => {
    mockUseSmSync.mockReturnValue({ syncing: false, awaitingSnapshot: false, result, sync: mockSync })
    render(<SmSyncButton />)
    const el = screen.getByText(text as string | RegExp)
    expect(el.style.fontSize).toBe('11px')
    expect(el.style.color).toBe(ink)
  })
})
