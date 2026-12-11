// SNELTOETSEN-1-REST-1 — the one shortcut registry: the matcher, the key caps and the labels behind every row.
import { describe, it, expect } from 'vitest'
import { NAMED_KEYS, POINTER_KEYS, SHORTCUTS, SHORTCUT_SCOPES, capText, isApplePlatform, matchesShortcut, shortcutCaps, shortcutLabelKey } from './shortcuts'

// A keydown shape with every modifier off unless the case says otherwise.
const press = (key: string | undefined, mods: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) =>
  ({ key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods })

// The seven shipped common bundles, read as raw JSON (the keysExist guard skips runtime-built keys, so this test owns them).
const BUNDLES = import.meta.glob('/src/i18n/locales/*/common.json', { import: 'default', eager: true }) as Record<string, unknown>
const lookup = (bundle: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), bundle)

describe('matchesShortcut', () => {
  it('takes Cmd or Ctrl as the mod key and leaves Shift open where the chord does (settings.search)', () => {
    expect(matchesShortcut(press('k', { metaKey: true }), 'settings.search')).toBe(true)
    expect(matchesShortcut(press('k', { ctrlKey: true }), 'settings.search')).toBe(true)
    expect(matchesShortcut(press('K', { metaKey: true, shiftKey: true }), 'settings.search')).toBe(true)
    expect(matchesShortcut(press('k'), 'settings.search')).toBe(false)
    expect(matchesShortcut(press('j', { metaKey: true }), 'settings.search')).toBe(false)
  })

  it('refuses Shift where the chord pins it off, and reads Caps Lock as the same key (textPopout.save)', () => {
    expect(matchesShortcut(press('s', { ctrlKey: true }), 'textPopout.save')).toBe(true)
    expect(matchesShortcut(press('S', { metaKey: true }), 'textPopout.save')).toBe(true)
    expect(matchesShortcut(press('S', { metaKey: true, shiftKey: true }), 'textPopout.save')).toBe(false)
  })

  it('opens the overview on the slash key and on its question-mark form, never without the mod key', () => {
    expect(matchesShortcut(press('/', { metaKey: true }), 'overview.open')).toBe(true)
    expect(matchesShortcut(press('?', { ctrlKey: true, shiftKey: true }), 'overview.open')).toBe(true)
    expect(matchesShortcut(press('?', { shiftKey: true }), 'overview.open')).toBe(false)
    expect(matchesShortcut(press('/'), 'overview.open')).toBe(false)
  })

  it('opens the overview on a Mac layout where / is shifted (Cmd+Shift+7 arrives as 7, Cmd+Shift+: as :), never on Cmd+7', () => {
    expect(matchesShortcut(press('7', { metaKey: true, shiftKey: true }), 'overview.open')).toBe(true)
    expect(matchesShortcut(press(':', { metaKey: true, shiftKey: true }), 'overview.open')).toBe(true)
    expect(matchesShortcut(press('7', { metaKey: true }), 'overview.open')).toBe(false)
    expect(matchesShortcut(press('7', { shiftKey: true }), 'overview.open')).toBe(false)
  })

  it('pins Alt where the chord holds it (editor.heading)', () => {
    expect(matchesShortcut(press('2', { metaKey: true, altKey: true }), 'editor.heading')).toBe(true)
    expect(matchesShortcut(press('2', { metaKey: true }), 'editor.heading')).toBe(false)
  })

  it('tells Enter (send, any mod) from Shift+Enter (new line)', () => {
    expect(matchesShortcut(press('Enter'), 'composer.send')).toBe(true)
    expect(matchesShortcut(press('Enter', { metaKey: true }), 'composer.send')).toBe(true)
    expect(matchesShortcut(press('Enter', { shiftKey: true }), 'composer.send')).toBe(false)
    expect(matchesShortcut(press('Enter', { shiftKey: true }), 'composer.newLine')).toBe(true)
  })

  it('never matches a keydown without a key (browser autofill)', () => {
    expect(matchesShortcut(press(undefined, { metaKey: true }), 'settings.search')).toBe(false)
  })
})

describe('shortcutCaps', () => {
  it('shows the mod key as ⌘ on Apple platforms and as the named Ctrl key elsewhere', () => {
    expect(shortcutCaps('settings.search', true)).toEqual([{ kind: 'glyph', text: '⌘' }, { kind: 'glyph', text: 'K' }])
    expect(shortcutCaps('settings.search', false)).toEqual([{ kind: 'named', name: 'ctrl' }, { kind: 'glyph', text: 'K' }])
  })

  it('names Shift and the named main keys, and keeps a symbol key as it is', () => {
    expect(shortcutCaps('composer.newLine', false)).toEqual([{ kind: 'named', name: 'shift' }, { kind: 'named', name: 'enter' }])
    expect(shortcutCaps('popup.close', true)).toEqual([{ kind: 'named', name: 'escape' }])
    expect(shortcutCaps('overview.open', true)).toEqual([{ kind: 'glyph', text: '⌘' }, { kind: 'glyph', text: '/' }])
  })

  it('shows Alt as ⌥ on Apple, names Delete and the pointer actions, and renders a cap as glyph or key name', () => {
    expect(shortcutCaps('editor.heading', true)).toEqual([{ kind: 'glyph', text: '⌘' }, { kind: 'glyph', text: '⌥' }, { kind: 'glyph', text: '2' }])
    expect(shortcutCaps('editor.heading', false)).toEqual([{ kind: 'named', name: 'ctrl' }, { kind: 'named', name: 'alt' }, { kind: 'glyph', text: '2' }])
    expect(shortcutCaps('workflow.deleteSelection', false)).toEqual([{ kind: 'named', name: 'delete' }])
    expect(shortcutCaps('workflow.multiSelect', true)).toEqual([{ kind: 'glyph', text: '⌘' }, { kind: 'named', name: 'click' }])
    expect(shortcutCaps('workflow.boxSelect', false)).toEqual([{ kind: 'named', name: 'shift' }, { kind: 'named', name: 'drag' }])
    const echo = (key: string) => key
    expect(capText({ kind: 'glyph', text: '⌘' }, echo)).toBe('⌘')
    expect(capText({ kind: 'named', name: 'delete' }, echo)).toBe('shortcuts.keys.delete')
    for (const name of POINTER_KEYS) expect(NAMED_KEYS).toContain(name)
  })
})

describe('isApplePlatform', () => {
  it('reads a Mac or iOS user agent as Apple and anything else as not', () => {
    expect(isApplePlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5)')).toBe(true)
    expect(isApplePlatform('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe(true)
    expect(isApplePlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(false)
    expect(isApplePlatform('Mozilla/5.0 (X11; Linux x86_64)')).toBe(false)
  })
})

describe('the registry', () => {
  it('has unique ids, only known scopes and at least one row per scope', () => {
    const ids = SHORTCUTS.map(row => row.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const row of SHORTCUTS) expect(SHORTCUT_SCOPES).toContain(row.scope)
    for (const scope of SHORTCUT_SCOPES) expect(SHORTCUTS.some(row => row.scope === scope)).toBe(true)
  })

  it('reuses the editor toolbar labels and owns the rest under shortcuts.actions', () => {
    expect(shortcutLabelKey('editor.bold')).toBe('editor.bold')
    expect(shortcutLabelKey('settings.search')).toBe('shortcuts.actions.settings.search')
  })

  it('has a label for every row, scope and named key, plus the title, in all seven locales', () => {
    const paths = [
      'shortcuts.title',
      ...SHORTCUTS.map(row => shortcutLabelKey(row.id)),
      ...SHORTCUT_SCOPES.map(scope => `shortcuts.scopes.${scope}`),
      ...NAMED_KEYS.map(name => `shortcuts.keys.${name}`),
    ]
    const locales = Object.keys(BUNDLES).map(path => path.split('/').at(-2))
    expect(locales.sort()).toEqual(['de', 'en', 'es', 'fr', 'it', 'nl', 'pt'])
    const missing = Object.entries(BUNDLES).flatMap(([file, bundle]) =>
      paths.filter(path => typeof lookup(bundle, path) !== 'string' || !(lookup(bundle, path) as string).trim()).map(path => `${file}: ${path}`))
    expect(missing).toEqual([])
  })
})
