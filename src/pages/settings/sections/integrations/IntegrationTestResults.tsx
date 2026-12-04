/**
 * IntegrationTestResults — renders POST /integrations/{connector}/test's
 * result (SM-CREDS-2, CONTRACT-CHANGELOG.md): the NEW dual `results` shape
 * (one line per credential API, tested separately) when the backend has
 * landed it, or the OLD single-outcome shape otherwise — both stay valid on
 * the wire, so this component branches on which one it received rather than
 * on the connector.
 */
import CalloutBox from '@/components/ui/CalloutBox'
import StatusLine, { type StatusTone } from '@/components/ui/StatusLine'
import { BodyText, Caption, SectionTitle } from '@/components/ui/typography'
import type { TestFailure, TestSuccess, DualTestResult, DualTestOutcome, TestReasonCode } from './integrationsApi'

export type TestOutcome = TestSuccess | TestFailure | DualTestResult

interface Props {
  result: TestOutcome
  t: (key: string | string[], opts?: Record<string, unknown>) => string
}

// Failure sentence: the translated reason, plus the server message through one ICU key (no hand-built joiner).
function failureText(t: Props['t'], outcome: DualTestOutcome): string {
  const reason = t([`integrations.reason.${outcome.reason_code as TestReasonCode}`, 'integrations.connection.testFailed'])
  return outcome.message ? t('integrations.connection.testFailedDetail', { reason, message: outcome.message }) : reason
}

// One dual-result line through the shared StatusLine idiom (CONSISTENT-STATUS-1): the API's own
// title above it, the state as the label ("Connected as …" / "Test failed"), the optional "tested
// on" meta on the same row, and the translated reason + server message as the detail under it.
// SM-TEST-PER-BLOCK-1: exported for the per-block footer, which sits under a group label that
// already names the API and therefore passes showTitle={false}.
export function ResultLine({ titleKey, outcome, t, showTitle = true, meta }: {
  titleKey: string; outcome: DualTestOutcome; t: Props['t']; showTitle?: boolean
  // The "tested on …" stamp of the block, rendered as the line's meta (ConnectionBlockTest).
  meta?: string
}) {
  // A cap hit is a calm warning (BE L-13: the probe could not run), every other failure stays danger.
  const tone: StatusTone = outcome.ok ? 'success' : outcome.reason_code === 'limit_reached' ? 'warning' : 'danger'
  const okLabel = outcome.connected_as
    ? t('integrations.connection.testOk', { name: outcome.connected_as })
    : t('integrations.connection.testOk', { name: '' }).trim()
  return (
    <div style={{ padding: '4px 0' }}>
      {showTitle && <SectionTitle as="div">{t(titleKey)}</SectionTitle>}
      <StatusLine
        tone={tone}
        label={outcome.ok ? okLabel : t('integrations.connection.testFailed')}
        meta={meta}
        detail={outcome.ok ? undefined : failureText(t, outcome)}
      />
    </div>
  )
}

// Dual shape ('results' present) → two ResultLines; legacy shape → the single
// CalloutBox exactly as the card rendered before SM-CREDS-2. Since SM-TEST-PER-BLOCK-1 a grouped
// card renders ConnectionBlockTest per group instead, so the dual branch waits for the next
// connector that answers with `results` without field groups (kept, covered by its own test).
export default function IntegrationTestResults({ result, t }: Props) {
  if ('results' in result) {
    return (
      <div style={{ marginBottom: 12 }}>
        <ResultLine titleKey="integrations.connection.tokenApiTitle" outcome={result.results.token_api} t={t} />
        <ResultLine titleKey="integrations.connection.companyApiTitle" outcome={result.results.company_api} t={t} />
        {result.correlation_id && (
          <Caption>{t('integrations.connection.correlation', { id: result.correlation_id })}</Caption>
        )}
      </div>
    )
  }

  if (result.ok === true) {
    return <CalloutBox variant="success">{t('integrations.connection.testOk', { name: result.connected_as })}</CalloutBox>
  }

  // A cap hit is a calm warning, every other failure stays danger.
  const variant = result.reason_code === 'limit_reached' ? 'warning' : 'danger'
  return (
    <CalloutBox variant={variant} title={t([`integrations.reason.${result.reason_code}`, 'integrations.connection.testFailed'])}>
      <BodyText>{result.message}</BodyText>
      {result.correlation_id && <Caption>{t('integrations.connection.correlation', { id: result.correlation_id })}</Caption>}
    </CalloutBox>
  )
}
