/**
 * StatusLine: the ONE idiom for a status fact on a settings surface (CONSISTENT-STATUS-1, Danny 04-12):
 * a tone icon, the state as a SectionTitle in the tone colour, an optional "when" caption on the same
 * row ("checked on …", "last synchronised on …") and an optional reason caption under it. The tone
 * names ARE the §4 token names, so the colour can never drift from the token; a caller overrides the
 * icon only for a documented state (the health badge's "not checked yet" question mark).
 */
import type { CSSProperties, ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { AlertTriangle, CheckCircle2, CircleDashed, XCircle } from 'lucide-react'
import { Caption, SectionTitle } from './typography'

export type StatusTone = 'success' | 'danger' | 'warning' | 'muted'

// Tone → colour token + default icon; colour is never the only signal (§6), the icon always rides along.
// Module-private (react-refresh: the file exports only the component); the test asserts the token string itself.
const STATUS_TONE: Record<StatusTone, { color: string; Icon: LucideIcon }> = {
  success: { color: 'var(--color-success-text)', Icon: CheckCircle2 },
  danger: { color: 'var(--color-danger-text)', Icon: XCircle },
  warning: { color: 'var(--color-warning-text)', Icon: AlertTriangle },
  muted: { color: 'var(--text-muted)', Icon: CircleDashed },
}

export interface StatusLineProps {
  tone: StatusTone
  // The state itself: a short translated phrase that names its subject ("Connection works", "Sync active").
  label: ReactNode
  // Same-row caption: the when ("checked on …"); never a second status.
  meta?: ReactNode
  // Under the row: the reason or the server text behind a failure, as a Caption paragraph.
  detail?: ReactNode
  // Documented override of the tone's icon (the health badge's not-checked-yet question mark).
  icon?: LucideIcon
  // Native tooltip, e.g. the raw server message behind a translated reason.
  title?: string
  testId?: string
  // Layout only (margins); identity never (§4).
  style?: CSSProperties
}

// One status row plus its optional detail; the row colour carries the icon, the label says it in words.
export default function StatusLine({ tone, label, meta, detail, icon, title, testId, style }: StatusLineProps) {
  const { color, Icon: ToneIcon } = STATUS_TONE[tone]
  const Icon = icon ?? ToneIcon
  return (
    <div data-testid={testId} data-tone={tone} title={title} style={style}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color }}>
        <Icon size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
        <SectionTitle as="span" style={{ color }}>{label}</SectionTitle>
        {meta && <Caption>{meta}</Caption>}
      </div>
      {detail && <Caption as="p" style={{ marginTop: 2 }}>{detail}</Caption>}
    </div>
  )
}
