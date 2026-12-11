// SNELTOETSEN-1-REST-1 — Cmd/Ctrl+/ toggles the shortcut overview from anywhere; a bare ? or / never does (WCAG 2.1.4).
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import i18n from '@/i18n'
import ShortcutsOverviewHost from './ShortcutsOverviewHost'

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

  it('ignores a bare question mark or slash, so typing one never opens it', () => {
    render(<ShortcutsOverviewHost />)
    fireEvent.keyDown(window, { key: '?', shiftKey: true })
    fireEvent.keyDown(window, { key: '/' })
    expect(overview()).toBeNull()
  })
})
