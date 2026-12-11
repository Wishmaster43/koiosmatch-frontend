/**
 * ShortcutKeys — the caps of one registry shortcut (lib/shortcuts), platform
 * aware: ⌘ and ⌥ on Apple platforms, the localized Ctrl and Alt elsewhere. A
 * key renders as a <kbd> chip; a pointer action (click, drag) completes the
 * chord as plain caption text, because it is not a key. The overview uses this
 * per row; a one-line hint inside other chrome uses hooks/useShortcutText.
 */
import { useTranslation } from 'react-i18next'
import { POINTER_KEYS, capText, isApplePlatform, shortcutCaps, type ShortcutId } from '@/lib/shortcuts'
import { Caption, Mono } from './typography'

interface ShortcutKeysProps {
  // The registry row whose keys are shown.
  id: ShortcutId
}

// Renders the caps in press order with a small gap and no "+" (the caps read as one chord).
export default function ShortcutKeys({ id }: ShortcutKeysProps) {
  const { t } = useTranslation('common')
  const caps = shortcutCaps(id, isApplePlatform())
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-1)' }}>
      {caps.map((cap, i) => (cap.kind === 'named' && POINTER_KEYS.includes(cap.name)
        ? <Caption key={i}>{capText(cap, t)}</Caption>
        : (
          // A key cap: caption size and colour, the mono face, a neutral hairline (a key is not a status, so no tint).
          <Caption key={i} as="kbd" style={{ minWidth: 'var(--space-5)', padding: '0 var(--space-1)', textAlign: 'center',
            border: '1px solid var(--border)', borderRadius: 'var(--space-1)' }}>
            <Mono>{capText(cap, t)}</Mono>
          </Caption>
        )))}
    </span>
  )
}
