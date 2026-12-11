/**
 * SETTINGS-GUARD-HASH-1 — a dirty section must not silently lose its unsaved
 * changes when the user clicks a #settings/... deep link elsewhere on the page.
 * Covers: dirty + hashchange → confirm appears; cancel restores the OLD hash;
 * confirm navigates to the NEW location. Heavy registry/auth/apps deps are
 * mocked down to two minimal nav groups so this stays a shell-only test.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { useContext } from 'react'
import i18n from '@/i18n'
import SettingsPage from './SettingsPage'
import { SettingsDirtyContext } from './lib/settingsDirty'

// Two visible groups/tabs — the second tab's body reports itself dirty via the
// shared SettingsDirtyContext, mirroring how a real migrated section behaves.
function DirtySection() {
  // SettingsDirtyContext lives in untyped lib/settingsDirty.js (createContext(null)) —
  // this test always renders under the shell's real provider, so cast past the inferred null-only type.
  const ctx = useContext(SettingsDirtyContext) as unknown as { report: (d: boolean) => void }
  return <button onClick={() => ctx.report(true)}>make-dirty</button>
}

vi.mock('./registry', () => ({
  NAV_GROUPS: [
    { key: 'general', icon: null, items: [{ id: 'tab_a', render: () => <div>tab-a-body</div> }] },
    { key: 'other', icon: null, items: [{ id: 'tab_b', render: () => <DirtySection /> }] },
  ],
}))

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    isSuperAdmin: () => true,
    hasModule: () => true,
    hasPermission: () => true,
  }),
}))

// NAV-PALETTE (F3): the shell tests mock every data source; the sidebar colour hook too.
vi.mock('./catalog/useSettingsNavColors', () => ({ useSettingsNavColors: () => ({ colorOf: () => undefined, map: {}, itemOf: () => undefined }) }))
vi.mock('@/context/AppsContext', () => ({
  useApps: () => ({ isAppEnabled: () => true }),
}))

afterEach(() => {
  window.location.hash = ''
  vi.clearAllMocks()
})

describe('SettingsPage — hashchange dirty-guard', () => {
  it('dirty + hashchange shows the unsaved-changes confirm', async () => {
    render(<SettingsPage />)
    // Land on tab_b (general/tab_a is the default first tab; navigate via a real hashchange).
    act(() => { window.location.hash = '#settings/other/tab_b'; window.dispatchEvent(new HashChangeEvent('hashchange')) })
    await waitFor(() => expect(screen.getByText('make-dirty')).toBeInTheDocument())
    fireEvent.click(screen.getByText('make-dirty'))

    // Simulate the browser having already applied a new hash before the handler runs.
    act(() => { window.location.hash = '#settings/general/tab_a'; window.dispatchEvent(new HashChangeEvent('hashchange')) })

    expect(await screen.findByText(i18n.t('settings:common.unsavedConfirm'))).toBeInTheDocument()
  })

  it('cancel restores the old hash and keeps the dirty tab open', async () => {
    render(<SettingsPage />)
    act(() => { window.location.hash = '#settings/other/tab_b'; window.dispatchEvent(new HashChangeEvent('hashchange')) })
    await waitFor(() => expect(screen.getByText('make-dirty')).toBeInTheDocument())
    fireEvent.click(screen.getByText('make-dirty'))

    act(() => { window.location.hash = '#settings/general/tab_a'; window.dispatchEvent(new HashChangeEvent('hashchange')) })
    await screen.findByText(i18n.t('settings:common.unsavedConfirm'))

    fireEvent.click(screen.getByText(i18n.t('common:cancel')))

    await waitFor(() => expect(window.location.hash).toBe('#settings/other/tab_b'))
    expect(screen.getByText('make-dirty')).toBeInTheDocument()
  })

  it('confirm navigates to the new location and clears the dirty flag', async () => {
    render(<SettingsPage />)
    act(() => { window.location.hash = '#settings/other/tab_b'; window.dispatchEvent(new HashChangeEvent('hashchange')) })
    await waitFor(() => expect(screen.getByText('make-dirty')).toBeInTheDocument())
    fireEvent.click(screen.getByText('make-dirty'))

    act(() => { window.location.hash = '#settings/general/tab_a'; window.dispatchEvent(new HashChangeEvent('hashchange')) })
    await screen.findByText(i18n.t('settings:common.unsavedConfirm'))

    fireEvent.click(screen.getByText(i18n.t('common:confirm')))

    await waitFor(() => expect(screen.getByText('tab-a-body')).toBeInTheDocument())
    await waitFor(() => expect(window.location.hash).toBe('#settings/general/tab_a'))
  })
})

// SNELTOETSEN-1-REST-1: Cmd/Ctrl+K binds through the shared registry (settings.search) and the bar names the chord.
describe('SettingsPage — Cmd/Ctrl+K', () => {
  it('opens the settings search on Cmd+K and on Ctrl+K, and the search bar shows the Ctrl chord off a Mac', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')
    const search = () => screen.queryByRole('dialog', { name: i18n.t('settings:shell.search') })
    const { unmount } = render(<SettingsPage />)
    expect(screen.getByText(`${i18n.t('common:shortcuts.keys.ctrl')}+K`)).toBeInTheDocument()
    expect(search()).toBeNull()
    fireEvent.keyDown(window, { key: 'k', metaKey: true })
    expect(search()).toBeInTheDocument()
    unmount()
    render(<SettingsPage />)
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(search()).toBeInTheDocument()
    vi.restoreAllMocks()
  })
})

