/**
 * IntegrationHealthBadge: the permanent green/red/grey connection status of a
 * connector, with the last check date and time and, on error, the reason text.
 * CONSISTENT-STATUS-1: rendered through the shared StatusLine atom, the same idiom
 * as every other status fact on the connection card.
 */
import { useTranslation } from 'react-i18next'
import { HelpCircle } from 'lucide-react'
import StatusLine, { type StatusTone } from '@/components/ui/StatusLine'
import ErrorBanner from '@/components/ui/ErrorBanner'
import { useDateFormat } from '@/lib/datetime'
import { normalizeReasonCode } from './reasonCode'
import type { IntegrationHealth } from './useIntegrationHealth'

// Health state → status tone (the §4 token names); "unknown" keeps its question mark.
const TONE: Record<IntegrationHealth['state'], StatusTone> = { ok: 'success', error: 'danger', unknown: 'muted' }

// The status line (colour is never the only signal); the error detail sits under it as a Caption.
export default function IntegrationHealthBadge({ health, unavailable = false, onRetry }: {
  health: IntegrationHealth
  /** The health request itself failed: show an honest 'unavailable' line instead of 'not checked yet'. */
  unavailable?: boolean
  onRetry?: () => void
}) {
  const { t, i18n } = useTranslation('settings')
  const { formatDateTime } = useDateFormat()
  if (unavailable) {
    return (
      <div data-testid="integration-health" style={{ marginBottom: 8 }}>
        <ErrorBanner variant="subtle" onRetry={onRetry}>{t('integrations.health.unavailable')}</ErrorBanner>
      </div>
    )
  }
  // Translated code label when known, else the server text.
  const bareCode = normalizeReasonCode(health.errorCode)
  const codeKey = bareCode ? `integrations.reason.${bareCode}` : ''
  const detail = health.state === 'error'
    ? (codeKey && i18n.exists(codeKey, { ns: 'settings' }) ? t(codeKey) : health.errorMessage)
    : null
  const time = health.checkedAt ? formatDateTime(health.checkedAt) : ''
  return (
    <StatusLine
      testId="integration-health"
      tone={TONE[health.state]}
      icon={health.state === 'unknown' ? HelpCircle : undefined}
      title={health.state === 'error' ? health.errorMessage ?? undefined : undefined}
      label={t(`integrations.health.${health.state}`)}
      meta={time ? t('integrations.health.checkedAt', { time }) : undefined}
      detail={detail ?? undefined}
      style={{ marginBottom: 8 }}
    />
  )
}
