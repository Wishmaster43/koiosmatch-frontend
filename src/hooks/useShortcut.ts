/**
 * useShortcut — binds one registry shortcut (lib/shortcuts) to a handler on the
 * window, once: the handler is read off a ref, so a parent that re-renders per
 * keystroke never re-binds the listener. A key an inner element already handled
 * (defaultPrevented) and an auto-repeat while the keys are held are ignored, so
 * holding Cmd+S saves once and an editor's own binding wins over the page's.
 * While the shortcut overview is open every other binding pauses: the overview
 * is a help screen, and Cmd+K under it would open a palette behind it.
 * useShortcutText renders the same chord as one inline hint ("⌘K" / "Ctrl+K").
 */
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { capText, isApplePlatform, matchesShortcut, shortcutCaps, type ShortcutId } from '@/lib/shortcuts'

// The overview's open flag, shared by every binding on the page (one overview per window).
let overviewOpen = false

// Set by the overview host while it is open; every binding but the overview's own pauses meanwhile.
export function setShortcutOverviewOpen(open: boolean): void {
  overviewOpen = open
}

// Window-level binding for one registry shortcut; `enabled` false unbinds it.
export function useShortcut(id: ShortcutId, handler: (e: KeyboardEvent) => void, enabled = true): void {
  const handlerRef = useRef(handler)
  // Keeps the latest handler without re-binding the listener (REFS-IN-EFFECTS-1: written in an effect).
  useEffect(() => { handlerRef.current = handler })
  useEffect(() => {
    if (!enabled) return
    // Only an unhandled, first press of this exact chord reaches the handler.
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || !matchesShortcut(e, id)) return
      if (overviewOpen && id !== 'overview.open') return
      e.preventDefault()
      handlerRef.current(e)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [id, enabled])
}

// One-line hint for a registry shortcut: bare glyphs run together on Apple ("⌘K"), every other chord joins with "+" ("Ctrl+K").
export function useShortcutText(id: ShortcutId): string {
  const { t } = useTranslation('common')
  const caps = shortcutCaps(id, isApplePlatform())
  const bare = caps.every(cap => cap.kind === 'glyph')
  return caps.map(cap => capText(cap, t)).join(bare ? '' : '+')
}
