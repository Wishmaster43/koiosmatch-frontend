/**
 * SecretRevealField: the masked face of a stored secret with the ONE eye control that shows it on
 * explicit request (SECRET-REVEAL-1, Danny 03-12: stored keys stay masked, an eye icon reveals them).
 * Dumb atom: the caller fetches the value through its audited server route and passes it in; this
 * only paints the mask or the value, the eye in its two states, a spinner while fetching and one
 * translated error line. Nothing here logs, stores or caches the value.
 */
import { Eye, EyeOff } from 'lucide-react'
import Button from './Button'
import Spinner from './Spinner'
import { Caption, Mono } from './typography'

interface Props {
  // The masked face ("•••••••• 7f3a" or a plain mask), already translated by the caller.
  maskedText: string
  // The revealed value; undefined or null paints the mask.
  value?: string | null
  // The reveal request is in flight: spinner in the eye, control disabled.
  loading?: boolean
  // A translated refusal line under the face (no permission, empty, throttled, failed); null = none.
  error?: string | null
  onReveal: () => void
  onHide: () => void
  // The eye's accessible name and tooltip in each state, translated by the caller.
  revealLabel: string
  hideLabel: string
}

// Mask or value in the house mono face, the eye next to it, the error line under it.
export default function SecretRevealField({ maskedText, value, loading = false, error = null, onReveal, onHide, revealLabel, hideLabel }: Props) {
  const shown = value != null && value !== ''
  const label = shown ? hideLabel : revealLabel
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Mono data-testid="secret-face" style={{ wordBreak: 'break-all' }}>{shown ? value : maskedText}</Mono>
        <Button variant="ghost" size="sm" iconOnly aria-label={label} title={label} disabled={loading} onClick={shown ? onHide : onReveal}>
          {loading ? <Spinner size={12} /> : shown ? <EyeOff size={14} /> : <Eye size={14} />}
        </Button>
      </div>
      {error && <Caption as="p" style={{ color: 'var(--color-danger-text)', marginTop: 2 }}>{error}</Caption>}
    </div>
  )
}
