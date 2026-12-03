/**
 * useConnectionTest: the live "test connection" action of IntegrationConnectionCard
 * (SM-TEST-PER-BLOCK-1, Danny 03-12, verbatim: "en dan moet er knop komen om ze apart te testen").
 * One outcome for the single-probe connectors (HelloFlex, Werkzoeken) and one outcome PER
 * credential block for Shiftmanager (token_api / company_api), each behind its own button.
 * A 422 is the contract's "test failed" answer: its body IS the outcome, never a toast.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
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

  // Run one probe; a thrown 422 carries the outcome body, any other failure reads as unreachable.
  const run = async (block?: SmTestBlock) => {
    setTesting(block ?? 'all')
    if (block) setBlockResults((prev) => { const next = { ...prev }; delete next[block]; return next })
    else { setResult(null); setLegacyTestedAt(null) }
    let outcome: TestOutcome
    try {
      outcome = block ? await testIntegration(connector, block) : await testIntegration(connector)
    } catch (err) {
      const body = (err as { response?: { data?: TestFailure } })?.response?.data
      outcome = body ?? { ok: false, reason_code: 'unreachable', message: t('integrations.connection.testFailed'), correlation_id: '' }
    } finally {
      setTesting(null)
      onSettled()
    }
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
