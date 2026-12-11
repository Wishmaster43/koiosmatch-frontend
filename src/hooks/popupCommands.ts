/**
 * popupCommands — THE one key-HANDLING file for popups (walkthrough 21-08,
 * POP-UPS 3.2, verbatim: "a separate TSX for shortcut keys"). Every key that a popup handles app-wide is
 * handled HERE; its human-readable row (what the Cmd/Ctrl+/ overview lists) lives in the one
 * registry, lib/shortcuts (popup.close / popup.nextField / popup.previousField). Consumers:
 *   - useFocusTrap (every FloatingPanel modal + the standalone trapped panels)
 *     routes its keydown through this for Tab-trap; Escape itself now goes
 *     through the layered stack (useEscapeLayer, TRIAGE-3.3) instead.
 * A NEW popup shortcut (e.g. Cmd+Enter = primary action) lands as one case in
 * handlePopupKeydown + one row in lib/shortcuts SHORTCUTS, and then works everywhere.
 */

interface PopupKeyHandlers {
  // Focus cycle (Tab): only set by useFocusTrap, which knows the focusables.
  focusables?: () => HTMLElement[]
}

/**
 * Handle one keydown against the popup command table. Returns true when the
 * key was a command (handled), false when it should keep propagating freely.
 */
export function handlePopupKeydown(e: KeyboardEvent, { focusables }: PopupKeyHandlers): boolean {
  // Escape goes through the layered stack (useEscapeLayer, TRIAGE-3.3): the
  // trap and every overlay register as layers, and only the TOP layer closes —
  // this table only handles Tab-trap.
  if (e.key === 'Tab' && focusables) {
    const items = focusables()
    if (items.length === 0) { e.preventDefault(); return true }
    const first = items[0], last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); return true }
    if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); return true }
    return true
  }
  return false
}
