// SNELTOETSEN-1-REST-1 — Cmd/Ctrl+/ toggles the shortcut overview from anywhere; a bare ? or / never does (WCAG 2.1.4).
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import i18n from '@/i18n'
import ShortcutsOverviewHost from './ShortcutsOverviewHost'
import { useShortcut } from '@/hooks/useShortcut'

// A page binding next to the host, as the settings shell binds Cmd/Ctrl+K.
function SearchBinding({ onSearch }: { onSearch: () => void }) {
  useShortcut('settings.search', onSearch)
  return null
}

const overview = () => screen.queryByRole('dialog', { name: i18n.t('common:shortcuts.title') })

describe('ShortcutsOverviewHost', () => {
  it('opens on Cmd+/ and closes on the same chord, and opens on Ctrl+? too', () => {
    render(<ShortcutsOverviewHost />)
    expect(overview()).toBeNull()
    fireEvent.keyDown(window, { key: '/', metaKey: true })
    expect(overview()).toBeInTheDocument()
    fireEvent.keyDown(window, { key: '/', metaKey: true })
    expect(overview()).toBeNull()
    fireEvent.keyDown(window, { key: '?', ctrlKey: true, shiftKey: true })
    expect(overview()).toBeInTheDocument()
  })

  it('pauses the page bindings while it is open and releases them when it closes', () => {
    const onSearch = vi.fn()
    render(<><ShortcutsOverviewHost /><SearchBinding onSearch={onSearch} /></>)
    fireEvent.keyDown(window, { key: '/', ctrlKey: true })
    expect(overview()).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(onSearch).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: '/', ctrlKey: true })
    expect(overview()).toBeNull()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(onSearch).toHaveBeenCalledTimes(1)
  })

  it('ignores a bare question mark or slash, so typing one never opens it', () => {
    render(<ShortcutsOverviewHost />)
    fireEvent.keyDown(window, { key: '?', shiftKey: true })
    fireEvent.keyDown(window, { key: '/' })
    expect(overview()).toBeNull()
  })
})
