/**
 * ShortcutsOverview — the keyboard-shortcut overview (SNELTOETSEN-1-REST-1):
 * every registry row (lib/shortcuts) grouped per surface, the action on the
 * left and its keys on the right, in two columns where the panel is wide enough.
 * The list is its own scroll region with a tab stop, so a keyboard user can
 * scroll it when the window is short (WCAG 2.1.1, the TableScrollFrame idiom).
 * Presentational: ShortcutsOverviewHost owns the open state.
 */
import { useTranslation } from 'react-i18next'
import FloatingPanel from './FloatingPanel'
import ShortcutKeys from './ShortcutKeys'
import { BodyText, GroupLabel } from './typography'
import { SHORTCUTS, SHORTCUT_SCOPES, shortcutLabelKey } from '@/lib/shortcuts'
import { Z } from '@/lib/zIndexScale'

interface ShortcutsOverviewProps {
  // Whether the overview is shown (the panel mounts only while open).
  open: boolean
  // Called by the close button, Escape and the backdrop.
  onClose: () => void
}

// One section per surface with an h2 (the panel title is not a heading); each row pairs a dt (the action) with a dd (its keys).
export default function ShortcutsOverview({ open, onClose }: ShortcutsOverviewProps) {
  const { t } = useTranslation('common')
  return (
    // Above dropdown portals and confirm layers, below toasts: help opened over any screen stays on top of it.
    <FloatingPanel open={open} onClose={onClose} title={t('shortcuts.title')} width={640} zIndex={Z.toast - 1} scrollBody={false}>
      <div role="region" aria-label={t('shortcuts.title')} tabIndex={0} style={{ overflow: 'auto', flex: 1, padding: 'var(--space-5)' }}>
        {/* The columns sit on an unconstrained inner box: on the height-capped region itself they would overflow sideways, not scroll. */}
        <div style={{ columns: '2 260px', columnGap: 'var(--space-6)' }}>
        {SHORTCUT_SCOPES.map(scope => (
          <section key={scope} style={{ breakInside: 'avoid', marginBottom: 'var(--space-4)' }}>
            <GroupLabel as="h2" style={{ marginBottom: 'var(--space-1)' }}>{t(`shortcuts.scopes.${scope}`)}</GroupLabel>
            <dl style={{ margin: 0 }}>
              {SHORTCUTS.filter(row => row.scope === scope).map(row => (
                <div key={row.id} data-shortcut={row.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  gap: 'var(--space-3)', padding: 'var(--space-1) 0' }}>
                  <dt><BodyText as="span">{t(shortcutLabelKey(row.id))}</BodyText></dt>
                  <dd style={{ margin: 0, flexShrink: 0 }}><ShortcutKeys id={row.id} /></dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        </div>
      </div>
    </FloatingPanel>
  )
}
