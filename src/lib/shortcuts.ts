/**
 * shortcuts — THE one keyboard-shortcut registry (SNELTOETSEN-1-REST-1). Every
 * shortcut the overview (Cmd/Ctrl+/) shows is one row here, and the app's own
 * bindings match through `matchesShortcut` (via hooks/useShortcut), so a binding
 * never hard-codes its keys a second time. A row with `handledBy` documents a
 * binding that a library or a shared component owns; the overview lists it, the
 * matcher is never asked about it.
 * What is listed: the app's own bindings, the library bindings behind a visible
 * control (the rich-text toolbar) plus Underline (Cmd/Ctrl+U from StarterKit,
 * the third of bold/italic/underline, no toolbar button), and the library
 * defaults a user must know (the workflow canvas deletes the selection on
 * Delete/Backspace). What is NOT listed, on purpose: standard listbox and arrow
 * navigation (menus, sliders, tabs, the Koios mention menu), React Flow's
 * Space-pan and arrow-move, and the other TipTap bindings without a toolbar
 * control (strike, code, blockquote, code block, hard break, Mod-y).
 * Browser-safe by construction: the app's own bindings all carry Cmd/Ctrl (no
 * bare character keys, WCAG 2.1.4) and none collides with a browser default a
 * page cannot take over.
 */

// Surfaces in overview order; the heading is common:shortcuts.scopes.<scope>.
export const SHORTCUT_SCOPES = ['general', 'popups', 'composer', 'editor', 'tables', 'workflow', 'settings', 'textPopout'] as const
export type ShortcutScope = (typeof SHORTCUT_SCOPES)[number]

// One key press. `keys` are lowercase KeyboardEvent.key values (alternatives);
// a modifier flag true = must be held, false = must not be held, absent = either.
export interface ShortcutChord {
  keys: readonly string[]
  mod?: boolean
  alt?: boolean
  shift?: boolean
}

// One registry row: what the overview shows and how the app's own bindings match.
export interface ShortcutDef {
  // English id; the label is common:shortcuts.actions.<id> unless labelKey names an existing key.
  id: string
  scope: ShortcutScope
  // The chord the overview shows.
  chord: ShortcutChord
  // Extra chords that also trigger the row and are never shown (keyboard-layout aliases).
  alsoMatches?: readonly ShortcutChord[]
  // Who implements a documented-only row; absent = bound through useShortcut.
  handledBy?: string
  // An existing common key that already names this action (one source per label, §5).
  labelKey?: string
}

// The registry itself: one row per shortcut, grouped by SHORTCUT_SCOPES in the overview.
export const SHORTCUTS = [
  {
    id: 'overview.open', scope: 'general', chord: { keys: ['/', '?'], mod: true },
    // macOS reports the UNshifted key while Cmd+Shift is held (w3c-keyname documents it), so where
    // '/' is a shifted character (German, Spanish, Portuguese Apple layouts: Shift+7; French AZERTY:
    // Shift+:) Cmd+Shift+7 arrives as '7' and Cmd+Shift+: as ':'. Shift is pinned, so Cmd+7 (a
    // browser tab switch) never matches.
    alsoMatches: [{ keys: ['7', ':'], mod: true, shift: true }],
  },
  { id: 'popup.close', scope: 'popups', chord: { keys: ['escape'] }, handledBy: 'useEscapeLayer' },
  { id: 'popup.nextField', scope: 'popups', chord: { keys: ['tab'], shift: false }, handledBy: 'useFocusTrap' },
  { id: 'popup.previousField', scope: 'popups', chord: { keys: ['tab'], shift: true }, handledBy: 'useFocusTrap' },
  { id: 'composer.send', scope: 'composer', chord: { keys: ['enter'], shift: false },
    handledBy: 'KoiosPanel, AgentTestPanel, AgentForm and ThreadComposer where it has onSend (the conversation tab); the start-conversation pop-up sends with its button only' },
  { id: 'composer.newLine', scope: 'composer', chord: { keys: ['enter'], shift: true },
    handledBy: 'the multi-line chat fields (KoiosPanel, AgentTestPanel, ThreadComposer); AgentForm is a single-line test field' },
  { id: 'editor.bold', scope: 'editor', chord: { keys: ['b'], mod: true }, handledBy: 'TipTap StarterKit (RichTextEditor)', labelKey: 'editor.bold' },
  { id: 'editor.italic', scope: 'editor', chord: { keys: ['i'], mod: true }, handledBy: 'TipTap StarterKit (RichTextEditor)', labelKey: 'editor.italic' },
  { id: 'editor.underline', scope: 'editor', chord: { keys: ['u'], mod: true }, handledBy: 'TipTap StarterKit (RichTextEditor)', labelKey: 'editor.underline' },
  { id: 'editor.bulletList', scope: 'editor', chord: { keys: ['8'], mod: true, shift: true }, handledBy: 'TipTap StarterKit (RichTextEditor)', labelKey: 'editor.bulletList' },
  { id: 'editor.orderedList', scope: 'editor', chord: { keys: ['7'], mod: true, shift: true }, handledBy: 'TipTap StarterKit (RichTextEditor)', labelKey: 'editor.orderedList' },
  // The toolbar's heading button sets level 2, so the overview shows that level's binding.
  { id: 'editor.heading', scope: 'editor', chord: { keys: ['2'], mod: true, alt: true }, handledBy: 'TipTap StarterKit (RichTextEditor)', labelKey: 'editor.heading' },
  { id: 'editor.alignLeft', scope: 'editor', chord: { keys: ['l'], mod: true, shift: true }, handledBy: 'TipTap TextAlign (RichTextEditor)', labelKey: 'editor.alignLeft' },
  { id: 'editor.alignCenter', scope: 'editor', chord: { keys: ['e'], mod: true, shift: true }, handledBy: 'TipTap TextAlign (RichTextEditor)', labelKey: 'editor.alignCenter' },
  { id: 'editor.alignRight', scope: 'editor', chord: { keys: ['r'], mod: true, shift: true }, handledBy: 'TipTap TextAlign (RichTextEditor)', labelKey: 'editor.alignRight' },
  { id: 'editor.undo', scope: 'editor', chord: { keys: ['z'], mod: true, shift: false }, handledBy: 'TipTap StarterKit (RichTextEditor)', labelKey: 'editor.undo' },
  { id: 'editor.redo', scope: 'editor', chord: { keys: ['z'], mod: true, shift: true }, handledBy: 'TipTap StarterKit (RichTextEditor)', labelKey: 'editor.redo' },
  { id: 'table.selectRange', scope: 'tables', chord: { keys: ['click'], shift: true }, handledBy: 'DataTable (row checkboxes)' },
  { id: 'workflow.deleteSelection', scope: 'workflow', chord: { keys: ['delete', 'backspace'] }, handledBy: 'React Flow deleteKeyCode (WorkflowCanvasEditor)' },
  { id: 'workflow.multiSelect', scope: 'workflow', chord: { keys: ['click'], mod: true }, handledBy: 'React Flow multiSelectionKeyCode (Meta on macOS, Control elsewhere)' },
  { id: 'workflow.boxSelect', scope: 'workflow', chord: { keys: ['drag'], shift: true }, handledBy: 'React Flow selectionKeyCode' },
  { id: 'settings.search', scope: 'settings', chord: { keys: ['k'], mod: true } },
  { id: 'textPopout.save', scope: 'textPopout', chord: { keys: ['s'], mod: true, shift: false } },
] as const satisfies readonly ShortcutDef[]

// Every registry id, as a type, so a binding can only name a row that exists.
export type ShortcutId = (typeof SHORTCUTS)[number]['id']

// The subset of a DOM or React keyboard event the matcher reads.
export interface KeyLike {
  key?: string
  metaKey: boolean
  ctrlKey: boolean
  altKey?: boolean
  shiftKey: boolean
}

// Rows by id, read as the wide ShortcutDef so optional fields stay reachable.
const BY_ID: ReadonlyMap<string, ShortcutDef> = new Map(SHORTCUTS.map(s => [s.id, s]))

// The common-namespace key that names a row: its own labelKey, else shortcuts.actions.<id>.
export function shortcutLabelKey(id: ShortcutId): string {
  return BY_ID.get(id)?.labelKey ?? `shortcuts.actions.${id}`
}

// One chord against one event: one of its keys plus every modifier the chord pins.
function chordMatches(chord: ShortcutChord, key: string, e: KeyLike): boolean {
  if (!chord.keys.includes(key)) return false
  if (chord.mod !== undefined && chord.mod !== (e.metaKey || e.ctrlKey)) return false
  if (chord.alt !== undefined && chord.alt !== !!e.altKey) return false
  if (chord.shift !== undefined && chord.shift !== e.shiftKey) return false
  return true
}

// True when the event is this shortcut through its shown chord or one of its aliases.
// Cmd and Ctrl both count as `mod` on every platform, as the bindings did before the registry.
export function matchesShortcut(e: KeyLike, id: ShortcutId): boolean {
  const def = BY_ID.get(id)
  // A browser autofill keydown carries no key at all; it is never a shortcut.
  const key = typeof e.key === 'string' ? e.key.toLowerCase() : ''
  if (!def || !key) return false
  return [def.chord, ...(def.alsoMatches ?? [])].some(chord => chordMatches(chord, key, e))
}

// Named keys render through common:shortcuts.keys.<name>; every other key is its own glyph.
export const NAMED_KEYS = ['ctrl', 'alt', 'shift', 'enter', 'escape', 'tab', 'delete', 'click', 'drag'] as const
export type NamedKey = (typeof NAMED_KEYS)[number]
// Pointer actions: they complete a chord but are not keys, so they never render as a key cap.
export const POINTER_KEYS: readonly NamedKey[] = ['click', 'drag']
export type KeyCap = { kind: 'named'; name: NamedKey } | { kind: 'glyph'; text: string }

// The caps of one shortcut in press order (mod, alt, shift, key): ⌘ and ⌥ on Apple platforms, the localized Ctrl and Alt elsewhere.
export function shortcutCaps(id: ShortcutId, apple: boolean): KeyCap[] {
  const def = BY_ID.get(id)
  if (!def) return []
  const caps: KeyCap[] = []
  if (def.chord.mod) caps.push(apple ? { kind: 'glyph', text: '⌘' } : { kind: 'named', name: 'ctrl' })
  if (def.chord.alt) caps.push(apple ? { kind: 'glyph', text: '⌥' } : { kind: 'named', name: 'alt' })
  if (def.chord.shift) caps.push({ kind: 'named', name: 'shift' })
  const main = def.chord.keys[0]
  caps.push((NAMED_KEYS as readonly string[]).includes(main)
    ? { kind: 'named', name: main as NamedKey }
    : { kind: 'glyph', text: main.toUpperCase() })
  return caps
}

// The text of one cap: a glyph as it is, a named key through common:shortcuts.keys.<name>.
export function capText(cap: KeyCap, t: (key: string) => string): string {
  return cap.kind === 'glyph' ? cap.text : t(`shortcuts.keys.${cap.name}`)
}

// Apple platforms show ⌘ for the mod key; the user agent is the only signal every browser still sends.
export function isApplePlatform(userAgent: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  return /Mac|iPhone|iPad|iPod/.test(userAgent)
}
