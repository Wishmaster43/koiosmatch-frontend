/**
 * useSecretReveal: the reveal state of the connection card's secret fields (SECRET-REVEAL-1, Danny
 * 03-12). One GET per click on the audited route (BE IntegrationController::revealSecret: settings.update,
 * ten a minute in its own bucket, one audit row per call, never the value in a list or the settings GET).
 * The value lives in component state only: never a query cache, never logged, gone on hide, on a
 * connector switch and on unmount.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { revealIntegrationSecret, type ConnectorId, type SecretFieldKey } from './integrationsApi'

// One field's reveal state: the value while shown, the spinner flag, one translated refusal line.
export interface SecretRevealState { value?: string; loading: boolean; error: string | null }
const IDLE: SecretRevealState = { loading: false, error: null }

// The FE's own sentence per refusal (never the server prose): 403 no permission or module, 404 empty, 429 throttled.
export function revealErrorKey(err: unknown): string {
  const status = (err as { response?: { status?: number } })?.response?.status
  if (status === 403) return 'integrations.connection.secret.forbidden'
  if (status === 404) return 'integrations.connection.secret.empty'
  if (status === 429) return 'integrations.connection.secret.throttled'
  return 'integrations.connection.secret.failed'
}

// Owns the per-field reveal state of one connector; `stateOf` reads it, `reveal` fetches, `hide` forgets.
export function useSecretReveal(connector: ConnectorId) {
  const { t } = useTranslation('settings')
  const [states, setStates] = useState<Partial<Record<SecretFieldKey, SecretRevealState>>>({})
  // The connector whose answers may still land; written in an effect, never during render (REFS-IN-EFFECTS-1).
  const connectorRef = useRef(connector)
  useEffect(() => { connectorRef.current = connector }, [connector])

  // A connector switch forgets every revealed value and every pending answer of the previous connector.
  useEffect(() => { setStates({}) }, [connector])

  const stateOf = (field: SecretFieldKey): SecretRevealState => states[field] ?? IDLE

  // Fetch one secret; an answer that arrives after a connector switch is dropped, never shown under the new card.
  const reveal = async (field: SecretFieldKey) => {
    const asked = connector
    setStates((prev) => ({ ...prev, [field]: { loading: true, error: null } }))
    try {
      const value = await revealIntegrationSecret(asked, field)
      if (connectorRef.current !== asked) return
      setStates((prev) => ({ ...prev, [field]: { value, loading: false, error: null } }))
    } catch (err) {
      if (connectorRef.current !== asked) return
      setStates((prev) => ({ ...prev, [field]: { loading: false, error: t(revealErrorKey(err)) } }))
    }
  }

  // Hide forgets the value at once (the next reveal is a new audited request).
  const hide = (field: SecretFieldKey) => setStates((prev) => ({ ...prev, [field]: IDLE }))

  return { stateOf, reveal, hide }
}
