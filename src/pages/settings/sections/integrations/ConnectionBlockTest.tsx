/**
 * ConnectionBlockTest: the footer of ONE Shiftmanager credential group on the connection card
 * (SM-TEST-PER-BLOCK-1): the group's own "Test <group>" button and, after a run, the group's own
 * result line right under the fields it belongs to. Replaces the single "Test both" action, so a
 * person who filled in one block proves that block alone (Danny 03-12).
 * SM-CARD-VISIBLE-1: without a run in this session the line paints the server's persisted result of
 * the last test (settings GET `tests`), so the card always shows whether and when each block was
 * tested (Danny 03-12, verbatim: "altijd zien wanneer de connectie getest is").
 */
import Button from '@/components/ui/Button'
import Spinner from '@/components/ui/Spinner'
import { Caption } from '@/components/ui/typography'
import { useDateFormat } from '@/lib/datetime'
import { ResultLine } from './IntegrationTestResults'
import type { BlockTestRecord, DualTestOutcome } from './integrationsApi'
import type { BlockOutcome } from './useConnectionTest'

interface Props {
  // The group's title key: it names the button ("Test Token API") and the result line.
  titleKey: string
  // This session's outcome of the block (it carries the message and the reference); undefined = no run yet.
  outcome?: BlockOutcome
  // The server's persisted result of the last test; null = never tested, or the credentials changed since.
  persisted?: BlockTestRecord | null
  // This block's probe is running.
  testing: boolean
  // Another probe runs, or the form is dirty (the card says "save first" once, below the groups).
  disabled: boolean
  onTest: () => void
  t: (key: string | string[], opts?: Record<string, unknown>) => string
}

// The newer of two ISO stamps: the server's persisted time against the client clock of this session's run.
const newest = (a?: string | null, b?: string | null): string | undefined => (a && b ? (a >= b ? a : b) : a ?? b ?? undefined)

// One group footer: the test button, then the block's own ok/failed line (the stamp as its meta,
// CONSISTENT-STATUS-1) and its correlation id.
export default function ConnectionBlockTest({ titleKey, outcome, persisted, testing, disabled, onTest, t }: Props) {
  const { formatDateTime } = useDateFormat()
  // The line to paint: this session's outcome (message + reference) over the persisted record of the last test.
  const line: DualTestOutcome | undefined = outcome ?? (persisted
    ? { ok: persisted.ok, reason_code: persisted.reason_code ?? undefined, connected_as: persisted.connected_as ?? undefined }
    : undefined)
  const testedAt = newest(persisted?.tested_at, outcome?.tested_at)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div>
        <Button variant="secondary" onClick={onTest} disabled={disabled || testing}>
          {testing && <Spinner size={12} />}
          {t(testing ? 'integrations.connection.testingGroup' : 'integrations.connection.testGroup', { group: t(titleKey) })}
        </Button>
      </div>
      {line && (
        <div>
          <ResultLine titleKey={titleKey} outcome={line} t={t} showTitle={false}
            meta={testedAt ? t('integrations.connection.testedAt', { date: formatDateTime(testedAt) }) : undefined} />
          {outcome?.correlation_id && <Caption>{t('integrations.connection.correlation', { id: outcome.correlation_id })}</Caption>}
        </div>
      )}
    </div>
  )
}
