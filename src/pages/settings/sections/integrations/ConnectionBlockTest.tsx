/**
 * ConnectionBlockTest: the footer of ONE Shiftmanager credential group on the connection card
 * (SM-TEST-PER-BLOCK-1): the group's own "Test <group>" button and, after a run, the group's own
 * result line right under the fields it belongs to. Replaces the single "Test both" action, so a
 * person who filled in one block proves that block alone (Danny 03-12).
 */
import Button from '@/components/ui/Button'
import Spinner from '@/components/ui/Spinner'
import { Caption } from '@/components/ui/typography'
import { useDateFormat } from '@/lib/datetime'
import { ResultLine } from './IntegrationTestResults'
import type { BlockOutcome } from './useConnectionTest'

interface Props {
  // The group's title key: it names the button ("Test Token API") and the result line.
  titleKey: string
  outcome?: BlockOutcome
  // This block's probe is running.
  testing: boolean
  // Another probe runs, or the form is dirty (the card says "save first" once, below the groups).
  disabled: boolean
  onTest: () => void
  t: (key: string | string[], opts?: Record<string, unknown>) => string
}

// One group footer: the test button, then the block's own ok/failed line and correlation id.
export default function ConnectionBlockTest({ titleKey, outcome, testing, disabled, onTest, t }: Props) {
  const { formatDateTime } = useDateFormat()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div>
        <Button variant="secondary" onClick={onTest} disabled={disabled || testing}>
          {testing && <Spinner size={12} />}
          {t(testing ? 'integrations.connection.testingGroup' : 'integrations.connection.testGroup', { group: t(titleKey) })}
        </Button>
      </div>
      {outcome && (
        <div>
          <ResultLine titleKey={titleKey} outcome={outcome} t={t} showTitle={false} />
          {outcome.tested_at && <Caption as="p">{t('integrations.connection.testedAt', { date: formatDateTime(outcome.tested_at) })}</Caption>}
          {outcome.correlation_id && <Caption>{t('integrations.connection.correlation', { id: outcome.correlation_id })}</Caption>}
        </div>
      )}
    </div>
  )
}
