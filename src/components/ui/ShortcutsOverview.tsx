/**
 * ShortcutsOverview — the keyboard-shortcut overview (SNELTOETSEN-1-REST-1):
 * every registry row (lib/shortcuts) grouped per surface, the action on the
 * left and its key caps on the right. Presentational: ShortcutsOverviewHost
 * owns the open state and opens it app-wide with Cmd/Ctrl+/.
 */
import { useTranslation } from 'react-i18next'
import FloatingPanel from './FloatingPanel'
import ShortcutKeys from './ShortcutKeys'
import { BodyText, GroupLabel } from './typography'
import { SHORTCUTS, SHORTCUT_SCOPES, shortcutLabelKey } from '@/lib/shortcuts'

interface ShortcutsOverviewProps {
  open: boolean
  onClose: () => void
}

// One section per surface with a real heading; each row pairs a dt (the action) with a dd (its keys).
export default function ShortcutsOverview({ open, onClose }: ShortcutsOverviewProps) {
  const { t } = useTranslation('common')
  return (
    <FloatingPanel open={open} onClose={onClose} title={t('shortcuts.title')} width={440}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        {SHORTCUT_SCOPES.map(scope => (
          <section key={scope}>
            <GroupLabel as="h3" style={{ marginBottom: 'var(--space-1)' }}>{t(`shortcuts.scopes.${scope}`)}</GroupLabel>
            <dl style={{ margin: 0 }}>
              {SHORTCUTS.filter(row => row.scope === scope).map(row => (
                <div key={row.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  gap: 'var(--space-3)', padding: 'var(--space-1) 0' }}>
                  <dt><BodyText as="span">{t(shortcutLabelKey(row.id))}</BodyText></dt>
                  <dd style={{ margin: 0, flexShrink: 0 }}><ShortcutKeys id={row.id} /></dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </FloatingPanel>
  )
}
