/**
 * useConnectionTest: the live "test connection" action of IntegrationConnectionCard
 * (SM-TEST-PER-BLOCK-1, Danny 03-12, verbatim: "en dan moet er knop komen om ze apart te testen").
 * One outcome for the single-probe connectors (HelloFlex, Werkzoeken) and one outcome PER
 * credential block for Shiftmanager (token_api / company_api), each behind its own button.
 * TEST-200-1: every probe outcome is a 200 whose `ok` tells the result, so the resolved body IS the
 * outcome, never a toast; only a request-level refusal throws and is classified by failureOutcome.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiErrorMessage, notifyApiError } from '@/lib/extractApiError'
import type { TestOutcome } from './IntegrationTestResults'
import { testIntegration, type ConnectorId, type DualTestOutcome, type SmTestBlock, type TestFailure } from './integrationsApi'

// One block's outcome plus the correlation id of the answer it came from (the support reference).
// `tested_at` is the client-side ISO stamp of the run: in-session only, the server's persistent
// `tests` stamps (batch Y, SM-CARD-VISIBLE-1) replace it once the GET carries them.
export type BlockOutcome = DualTestOutcome & { correlation_id?: string; tested_at?: string }

// Which probe is running: one block, the whole connector ('all'), or nothing.
export type TestTarget = SmTestBlock | 'all'

// Read ONE block out of any answer shape: the dual `results` when present, else the legacy single outcome.
export function pickBlock(body: TestOutcome, block: SmTestBlock): BlockOutcome {
  const correlation = 'correlation_id' in body && body.correlation_id ? { correlation_id: body.correlation_id } : {}
  if ('results' in body) return { ...body.results[block], ...correlation }
  if (body.ok === true) return { ok: true, connected_as: body.connected_as }
  return { ok: false, reason_code: body.reason_code, message: body.message, ...correlation }
}

// The translate function the outcome sentences need (the settings namespace, with the ns override apiErrorMessage uses).
type TranslateFn = Parameters<typeof apiErrorMessage>[1] & ((key: string) => string)

// A thrown request-level refusal as a probe outcome, or null when it is not one (the caller toasts it): 429 is the
// route's own throttle (10 a minute) and reads as rate_limited with the FE sentence; a body that still carries
// ok:false (a server older than TEST-200-1 answered 422) is used as it is; a network failure reads as unreachable;
// a coded refusal (403 module or permission, 404 connector, 422 block validation) is not an outcome of the probe.
export function failureOutcome(err: unknown, t: TranslateFn): TestFailure | null {
  const response = (err as { response?: { status?: number; data?: Partial<TestFailure> } })?.response
  if (response?.status === 429) {
    return { ok: false, reason_code: 'rate_limited', message: t('integrations.connection.testThrottled'), correlation_id: '' }
  }
  const body = response?.data
  if (body?.ok === false && typeof body.reason_code === 'string') {
    return { ok: false, reason_code: body.reason_code, message: body.message ?? '', correlation_id: body.correlation_id ?? '' }
  }
  if (!response) return { ok: false, reason_code: 'unreachable', message: t('integrations.connection.testFailed'), correlation_id: '' }
  return null
}

// Owns the probe state of one connector card; `onSettled` runs after every probe (the health badge refresh).
export function useConnectionTest(connector: ConnectorId, onSettled: () => void) {
  const { t } = useTranslation('settings')
  const [testing, setTesting] = useState<TestTarget | null>(null)
  const [result, setResult] = useState<TestOutcome | null>(null)
  const [blockResults, setBlockResults] = useState<Partial<Record<SmTestBlock, BlockOutcome>>>({})
  // When the whole-connector run settled (client clock, in-session only).
  const [legacyTestedAt, setLegacyTestedAt] = useState<string | null>(null)

  // A connector switch drops the previous connector's outcomes.
  useEffect(() => { setResult(null); setBlockResults({}); setLegacyTestedAt(null) }, [connector])

  // Run one probe; the resolved body is the outcome (ok true or false), a thrown refusal becomes one through
  // failureOutcome, and a refusal that is no probe outcome toasts the FE's own sentence and stores nothing.
  const run = async (block?: SmTestBlock) => {
    setTesting(block ?? 'all')
    if (block) setBlockResults((prev) => { const next = { ...prev }; delete next[block]; return next })
    else { setResult(null); setLegacyTestedAt(null) }
    let outcome: TestOutcome | null = null
    try {
      outcome = block ? await testIntegration(connector, block) : await testIntegration(connector)
    } catch (err) {
      outcome = failureOutcome(err, t as TranslateFn)
      if (outcome === null) notifyApiError(err, t, t('integrations.connection.testFailed'))
    } finally {
      setTesting(null)
      onSettled()
    }
    if (outcome === null) return
    const testedAt = new Date().toISOString()
    if (block) setBlockResults((prev) => ({ ...prev, [block]: { ...pickBlock(outcome, block), tested_at: testedAt } }))
    else { setResult(outcome); setLegacyTestedAt(testedAt) }
  }

  // A passed probe's identity, in a fixed order: the whole-connector probe, then the token block, then the company block.
  const legacyName: string | null = result !== null && !('results' in result) && result.ok === true ? result.connected_as : null
  const tokenName: string | null = blockResults.token_api?.ok ? blockResults.token_api.connected_as ?? null : null
  const companyName: string | null = blockResults.company_api?.ok ? blockResults.company_api.connected_as ?? null : null
  const freshConnectedAs = legacyName ?? tokenName ?? companyName

  return { testing, result, legacyTestedAt, blockResults, run, freshConnectedAs }
}
