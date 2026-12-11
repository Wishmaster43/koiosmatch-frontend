// SNELTOETSEN-1-REST-1 — the shortcut overview lists every registry row under its surface, with platform-aware keys.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import i18n from '@/i18n'
import ShortcutsOverview from './ShortcutsOverview'
import { SHORTCUTS, SHORTCUT_SCOPES, shortcutLabelKey } from '@/lib/shortcuts'

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5)'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
const asUserAgent = (ua: string) => vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(ua)

afterEach(() => { vi.restoreAllMocks() })

describe('ShortcutsOverview', () => {
  it('lists every registry row under its surface heading, the action next to its keys', () => {
    asUserAgent(WINDOWS)
    render(<ShortcutsOverview open onClose={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: i18n.t('common:shortcuts.title') })
    for (const scope of SHORTCUT_SCOPES) {
      expect(within(dialog).getByRole('heading', { name: i18n.t(`common:shortcuts.scopes.${scope}`) })).toBeInTheDocument()
    }
    expect(dialog.querySelectorAll('dt')).toHaveLength(SHORTCUTS.length)
    const save = within(dialog).getByText(i18n.t(`common:${shortcutLabelKey('textPopout.save')}`))
    const row = save.closest('div') as HTMLElement
    expect(within(row).getByText(i18n.t('common:shortcuts.keys.ctrl'))).toBeInTheDocument()
    expect(within(row).getByText('S')).toBeInTheDocument()
  })

  it('shows ⌘ on a Mac and the localized Ctrl elsewhere, once per mod row', () => {
    const modRows = SHORTCUTS.filter(row => 'mod' in row.chord && row.chord.mod).length
    asUserAgent(MAC)
    const { unmount } = render(<ShortcutsOverview open onClose={() => {}} />)
    expect(screen.getAllByText('⌘')).toHaveLength(modRows)
    expect(screen.queryByText(i18n.t('common:shortcuts.keys.ctrl'))).toBeNull()
    unmount()
    asUserAgent(WINDOWS)
    render(<ShortcutsOverview open onClose={() => {}} />)
    expect(screen.getAllByText(i18n.t('common:shortcuts.keys.ctrl'))).toHaveLength(modRows)
  })

  it('closes through the panel close button and renders nothing while closed', () => {
    const onClose = vi.fn()
    const { rerender } = render(<ShortcutsOverview open onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: i18n.t('common:close') }))
    expect(onClose).toHaveBeenCalledTimes(1)
    rerender(<ShortcutsOverview open={false} onClose={onClose} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
