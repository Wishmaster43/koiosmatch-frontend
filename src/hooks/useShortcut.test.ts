// SNELTOETSEN-1-REST-1 — useShortcut binds one registry chord on the window; useShortcutText renders it as one hint.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, fireEvent } from '@testing-library/react'
import { setShortcutOverviewOpen, useShortcut, useShortcutText } from './useShortcut'

// Key echo (KEY-ECHO-TEST-1): the hint test asserts the key path, never a translated word.
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

afterEach(() => { vi.restoreAllMocks(); setShortcutOverviewOpen(false) })

describe('useShortcut', () => {
  it('runs the handler once on the chord and stops the browser default', () => {
    const handler = vi.fn()
    renderHook(() => useShortcut('settings.search', handler))
    const notPrevented = fireEvent.keyDown(window, { key: 'k', metaKey: true })
    expect(handler).toHaveBeenCalledTimes(1)
    expect(notPrevented).toBe(false)
  })

  it('ignores another key, a held-down repeat and a key an inner element already handled', () => {
    const handler = vi.fn()
    renderHook(() => useShortcut('settings.search', handler))
    fireEvent.keyDown(window, { key: 'j', metaKey: true })
    fireEvent.keyDown(window, { key: 'k', metaKey: true, repeat: true })
    const swallow = (e: Event) => e.preventDefault()
    document.addEventListener('keydown', swallow, { once: true })
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true })
    expect(handler).not.toHaveBeenCalled()
  })

  it('calls the latest handler after a re-render, and nothing once disabled or unmounted', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender, unmount } = renderHook(({ fn, on }) => useShortcut('textPopout.save', fn, on), { initialProps: { fn: first, on: true } })
    rerender({ fn: second, on: true })
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
    rerender({ fn: second, on: false })
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    rerender({ fn: second, on: true })
    unmount()
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    expect(second).toHaveBeenCalledTimes(1)
  })
})

describe('useShortcut while the overview is open', () => {
  it('pauses every binding but the overview chord, and resumes them when it closes', () => {
    const search = vi.fn()
    const overview = vi.fn()
    renderHook(() => { useShortcut('settings.search', search); useShortcut('overview.open', overview) })
    setShortcutOverviewOpen(true)
    const notPrevented = fireEvent.keyDown(window, { key: 'k', metaKey: true })
    fireEvent.keyDown(window, { key: '/', metaKey: true })
    expect(search).not.toHaveBeenCalled()
    expect(notPrevented).toBe(true)
    expect(overview).toHaveBeenCalledTimes(1)
    setShortcutOverviewOpen(false)
    fireEvent.keyDown(window, { key: 'k', metaKey: true })
    expect(search).toHaveBeenCalledTimes(1)
  })
})

describe('useShortcutText', () => {
  it('runs bare glyphs together on Apple and joins with a plus elsewhere', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5)')
    expect(renderHook(() => useShortcutText('settings.search')).result.current).toBe('⌘K')
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')
    expect(renderHook(() => useShortcutText('settings.search')).result.current).toBe('shortcuts.keys.ctrl+K')
    expect(renderHook(() => useShortcutText('composer.newLine')).result.current).toBe('shortcuts.keys.shift+shortcuts.keys.enter')
  })
})
