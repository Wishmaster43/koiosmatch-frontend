/**
 * shortcuts — THE one keyboard-shortcut registry (SNELTOETSEN-1-REST-1). Every
 * shortcut the app understands is one row here: the overview (Cmd/Ctrl+/) lists
 * every row per surface, and the app's own bindings match through
 * `matchesShortcut` (via hooks/useShortcut), so a binding never hard-codes its
 * keys a second time. A row with `handledBy` documents a binding that a library
 * or a shared component owns (TipTap, useFocusTrap, useEscapeLayer, DataTable,
 * the composers); the overview still lists it, so the inventory is complete.
 * Browser-safe by construction: the app's own bindings all carry Cmd/Ctrl (no
 * bare character keys, WCAG 2.1.4) and none collides with a browser default a
 * page cannot take over.
 */

// Surfaces in overview order; the heading is common:shortcuts.scopes.<scope>.
export const SHORTCUT_SCOPES = ['general', 'popups', 'composer', 'editor', 'tables', 'settings', 'textPopout'] as const
export type ShortcutScope = (typeof SHORTCUT_SCOPES)[number]

// One key press. `keys` are lowercase KeyboardEvent.key values (alternatives);
// a modifier flag true = must be held, false = must not be held, absent = either.
export interface ShortcutChord {
  keys: readonly string[]
  mod?: boolean
  shift?: boolean
}

export interface ShortcutDef {
  // English id; the label is common:shortcuts.actions.<id>.
  id: string
  scope: ShortcutScope
  chord: ShortcutChord
  // Who implements a documented-only row; absent = bound through useShortcut.
  handledBy?: string
  // An existing common key that already names this action (one source per label, §5).
  labelKey?: string
}

// The registry itself: one row per shortcut, grouped by SHORTCUT_SCOPES in the overview.
export const SHORTCUTS = [
  { id: 'overview.open', scope: 'general', chord: { keys: ['/', '?'], mod: true } },
  { id: 'popup.close', scope: 'popups', chord: { keys: ['escape'] }, handledBy: 'useEscapeLayer' },
  { id: 'popup.nextField', scope: 'popups', chord: { keys: ['tab'], shift: false }, handledBy: 'useFocusTrap' },
  { id: 'popup.previousField', scope: 'popups', chord: { keys: ['tab'], shift: true }, handledBy: 'useFocusTrap' },
  { id: 'composer.send', scope: 'composer', chord: { keys: ['enter'], shift: false }, handledBy: 'ThreadComposer, KoiosPanel, AgentTestPanel, AgentForm' },
  { id: 'composer.newLine', scope: 'composer', chord: { keys: ['enter'], shift: true }, handledBy: 'the textarea itself' },
  { id: 'editor.bold', scope: 'editor', chord: { keys: ['b'], mod: true }, handledBy: 'TipTap StarterKit (RichTextEditor)', labelKey: 'editor.bold' },
  { id: 'editor.italic', scope: 'editor', chord: { keys: ['i'], mod: true }, handledBy: 'TipTap StarterKit (RichTextEditor)', labelKey: 'editor.italic' },
  { id: 'editor.underline', scope: 'editor', chord: { keys: ['u'], mod: true }, handledBy: 'TipTap StarterKit (RichTextEditor)', labelKey: 'editor.underline' },
  { id: 'editor.undo', scope: 'editor', chord: { keys: ['z'], mod: true, shift: false }, handledBy: 'TipTap StarterKit (RichTextEditor)', labelKey: 'editor.undo' },
  { id: 'editor.redo', scope: 'editor', chord: { keys: ['z'], mod: true, shift: true }, handledBy: 'TipTap StarterKit (RichTextEditor)', labelKey: 'editor.redo' },
  { id: 'table.selectRange', scope: 'tables', chord: { keys: ['click'], shift: true }, handledBy: 'DataTable (row checkboxes)' },
  { id: 'settings.search', scope: 'settings', chord: { keys: ['k'], mod: true } },
  { id: 'textPopout.save', scope: 'textPopout', chord: { keys: ['s'], mod: true, shift: false } },
] as const satisfies readonly ShortcutDef[]

export type ShortcutId = (typeof SHORTCUTS)[number]['id']

// The subset of a DOM or React keyboard event the matcher reads.
export interface KeyLike {
  key?: string
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
}

const BY_ID: ReadonlyMap<string, ShortcutDef> = new Map(SHORTCUTS.map(s => [s.id, s]))

// The common-namespace key that names a row: its own labelKey, else shortcuts.actions.<id>.
export function shortcutLabelKey(id: ShortcutId): string {
  return BY_ID.get(id)?.labelKey ?? `shortcuts.actions.${id}`
}

// True when the event is this shortcut: one of its keys plus every modifier the chord pins.
// Cmd and Ctrl both count as `mod` on every platform, as the bindings did before the registry.
export function matchesShortcut(e: KeyLike, id: ShortcutId): boolean {
  const def = BY_ID.get(id)
  // A browser autofill keydown carries no key at all; it is never a shortcut.
  const key = typeof e.key === 'string' ? e.key.toLowerCase() : ''
  if (!def || !key || !def.chord.keys.includes(key)) return false
  const { mod, shift } = def.chord
  if (mod !== undefined && mod !== (e.metaKey || e.ctrlKey)) return false
  if (shift !== undefined && shift !== e.shiftKey) return false
  return true
}

// Named keys render through common:shortcuts.keys.<name>; every other key is its own glyph.
export const NAMED_KEYS = ['ctrl', 'shift', 'enter', 'escape', 'tab', 'click'] as const
export type NamedKey = (typeof NAMED_KEYS)[number]
export type KeyCap = { kind: 'named'; name: NamedKey } | { kind: 'glyph'; text: string }

// The key caps of one shortcut in press order: ⌘ on Apple platforms, the localized Ctrl elsewhere.
export function shortcutCaps(id: ShortcutId, apple: boolean): KeyCap[] {
  const def = BY_ID.get(id)
  if (!def) return []
  const caps: KeyCap[] = []
  if (def.chord.mod) caps.push(apple ? { kind: 'glyph', text: '⌘' } : { kind: 'named', name: 'ctrl' })
  if (def.chord.shift) caps.push({ kind: 'named', name: 'shift' })
  const main = def.chord.keys[0]
  caps.push((NAMED_KEYS as readonly string[]).includes(main)
    ? { kind: 'named', name: main as NamedKey }
    : { kind: 'glyph', text: main.toUpperCase() })
  return caps
}

// Apple platforms show ⌘ for the mod key; the user agent is the only signal every browser still sends.
export function isApplePlatform(userAgent: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  return /Mac|iPhone|iPad|iPod/.test(userAgent)
}
