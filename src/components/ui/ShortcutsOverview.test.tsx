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
  it('lists every registry row under its own surface heading, in registry order, the action next to its keys', () => {
    asUserAgent(WINDOWS)
    render(<ShortcutsOverview open onClose={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: i18n.t('common:shortcuts.title') })
    const sections = dialog.querySelectorAll('section')
    expect(sections).toHaveLength(SHORTCUT_SCOPES.length)
    SHORTCUT_SCOPES.forEach((scope, i) => {
      const section = sections[i] as HTMLElement
      expect(within(section).getByRole('heading', { level: 2 })).toHaveTextContent(i18n.t(`common:shortcuts.scopes.${scope}`))
      const actions = Array.from(section.querySelectorAll('dt')).map(dt => dt.textContent)
      expect(actions).toEqual(SHORTCUTS.filter(row => row.scope === scope).map(row => i18n.t(`common:${shortcutLabelKey(row.id)}`)))
    })
    expect(dialog.querySelectorAll('dt')).toHaveLength(SHORTCUTS.length)
    const save = within(dialog).getByText(i18n.t(`common:${shortcutLabelKey('textPopout.save')}`))
    const row = save.closest('div') as HTMLElement
    expect(within(row).getByText(i18n.t('common:shortcuts.keys.ctrl'))).toBeInTheDocument()
    expect(within(row).getByText('S')).toBeInTheDocument()
  })

  it('scrolls the list in its own named region with a tab stop, so a keyboard user can reach every row', () => {
    render(<ShortcutsOverview open onClose={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: i18n.t('common:shortcuts.title') })
    const region = within(dialog).getByRole('region', { name: i18n.t('common:shortcuts.title') })
    expect(region).toHaveAttribute('tabindex', '0')
    expect(region.querySelectorAll('dt')).toHaveLength(SHORTCUTS.length)
  })

  it('renders a key as a <kbd> cap and a pointer action (click, drag) as plain text', () => {
    asUserAgent(WINDOWS)
    render(<ShortcutsOverview open onClose={() => {}} />)
    const row = (id: string) => document.querySelector(`[data-shortcut="${id}"]`) as HTMLElement
    const multi = row('workflow.multiSelect')
    expect(within(multi).getByText(i18n.t('common:shortcuts.keys.ctrl')).closest('kbd')).not.toBeNull()
    expect(within(multi).getByText(i18n.t('common:shortcuts.keys.click')).closest('kbd')).toBeNull()
    const box = row('workflow.boxSelect')
    expect(within(box).getByText(i18n.t('common:shortcuts.keys.shift')).closest('kbd')).not.toBeNull()
    expect(within(box).getByText(i18n.t('common:shortcuts.keys.drag')).closest('kbd')).toBeNull()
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
