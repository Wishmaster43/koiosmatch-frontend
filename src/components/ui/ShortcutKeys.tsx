/**
 * ShortcutKeys — the key caps of one registry shortcut (lib/shortcuts), platform
 * aware: ⌘ on Apple platforms, the localized Ctrl elsewhere. The overview uses
 * it per row; a one-line hint inside other chrome uses hooks/useShortcutText.
 */
import { useTranslation } from 'react-i18next'
import { isApplePlatform, shortcutCaps, type ShortcutId } from '@/lib/shortcuts'
import { Caption, monoStyle } from './typography'

interface ShortcutKeysProps {
  // The registry row whose keys are shown.
  id: ShortcutId
}

// Renders the caps in press order as caption-size mono chips on a neutral hairline (a key is not a status, so no tint).
export default function ShortcutKeys({ id }: ShortcutKeysProps) {
  const { t } = useTranslation('common')
  const caps = shortcutCaps(id, isApplePlatform())
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-1)' }}>
      {caps.map((cap, i) => (
        <Caption key={i} as="kbd" style={{ ...monoStyle, minWidth: 22, padding: '1px 6px', textAlign: 'center',
          border: '1px solid var(--border)', borderRadius: 4 }}>
          {cap.kind === 'glyph' ? cap.text : t(`shortcuts.keys.${cap.name}`)}
        </Caption>
      ))}
    </span>
  )
}
