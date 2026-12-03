/**
 * IntegrationConnectionCard (INTEGRATIONS-SETTINGS-1, Settings → Integrations →
 * <connector> → Connection) — the per-connector connection settings + live
 * "test connection" card. One shared component drives all three connectors
 * (shiftmanager / helloflex / werkzoeken) from a per-connector FIELD SPEC below,
 * so a new connector is a spec entry, never a forked screen.
 *
 * Secret fields (api_key / client_secret) are WRITE-ONLY on the wire: the GET
 * shape only ever reports `has_*` (booleans) and, for a writer, the last four
 * characters as `<key>_hint` (SM-CARD-VISIBLE-1), never the stored value; the
 * PUT body omits the field entirely unless the user actually typed a new value
 * or explicitly cleared it (contract: koiosmatch-api/docs/contract/
 * INTEGRATIONS-CONTRACT.md, "PUT same route"). SECRET-REVEAL-1: the full value
 * is shown only on an explicit click, through its own audited route (useSecretReveal).
 *
 * Types below are hand-written: the spec carries request shapes only (routes are typed in
 * src/types/api-generated.ts, no 2xx schema).
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshCw, CheckCircle2, XCircle } from 'lucide-react'
import Button from '@/components/ui/Button'
import SaveButton from '@/components/ui/SaveButton'
import CalloutBox from '@/components/ui/CalloutBox'
import Spinner from '@/components/ui/Spinner'
import { PageTitle, Caption } from '@/components/ui/typography'
import { useDateFormat } from '@/lib/datetime'
import { notifyError } from '@/lib/notify'
import { extractApiError } from '@/lib/extractApiError'
import { useAuth } from '@/context/AuthContext'
import IntegrationTestResults from './IntegrationTestResults'
import { FIELD_SPEC } from './connectionFieldSpec'
import IntegrationConnectionFields, { type WorkingSettings, type SecretState, type FieldGroupId } from './IntegrationConnectionFields'
import ConnectionBlockTest from './ConnectionBlockTest'
import { useConnectionTest } from './useConnectionTest'
import { useSecretReveal } from './useSecretReveal'
import IntegrationHealthBadge from './IntegrationHealthBadge'
import IntegrationWebhookBlock from './IntegrationWebhookBlock'
import HelloflexActivityCard from './HelloflexActivityCard'
import { useIntegrationHealth } from './useIntegrationHealth'
import { isUuid } from '@/lib/uuid'
import {
  getIntegrationSettings,
  putIntegrationSettings,
  type ConnectorId,
  type SecretFieldKey,
} from './integrationsApi'

// The connection tab for one connector: load-once with alive guard, dirty check,
// optimistic save with revert on failure, and the live "test connection" action.
export default function IntegrationConnectionCard({ connector }: { connector: ConnectorId }) {
  const { t } = useTranslation('settings')
  const { formatDateTime } = useDateFormat()
  // Permanent connection health (hourly BE probe + manual test), refreshed after save and test.
  const { health, webhook, refresh: refreshHealth, isError: healthUnavailable } = useIntegrationHealth(connector)
  const [settings, setSettings] = useState<WorkingSettings | null>(null)
  const [initial, setInitial] = useState<WorkingSettings | null>(null)
  const [secrets, setSecrets] = useState<Record<string, SecretState>>({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  // SM-CARD-VISIBLE-1: the server persists each block's last test result; after a probe the card refetches the
  // settings silently (no loading state) and patches `tests` into both copies, so the stamp is the server's and
  // `dirty` stays what it was. The ref is written in an effect, never during render (REFS-IN-EFFECTS-1).
  const connectorRef = useRef(connector)
  useEffect(() => { connectorRef.current = connector }, [connector])
  const refreshTests = () => {
    if (connector !== 'shiftmanager') return
    // Deferred into the chain so a client that throws synchronously lands in the catch, never in the probe's finally.
    Promise.resolve().then(() => getIntegrationSettings('shiftmanager')).then((s) => {
      if (connectorRef.current !== 'shiftmanager' || !s || !('tests' in s)) return
      setSettings((prev) => (prev ? { ...prev, tests: s.tests } : prev))
      setInitial((prev) => (prev ? { ...prev, tests: s.tests } : prev))
    }).catch(() => { /* this session's outcome and its own stamp stay on the card; the next load shows the server's record */ })
  }
  // SM-TEST-PER-BLOCK-1: the probe state (one outcome, or one per Shiftmanager block) lives in its own hook.
  const test = useConnectionTest(connector, () => { refreshHealth(); refreshTests() })
  // SECRET-REVEAL-1: the reveal route is a settings.update route; a reader gets no eye (§3 no fake affordance).
  const auth = useAuth()
  const canReveal = auth?.hasPermission('settings.update') ?? false
  const secretReveal = useSecretReveal(connector)
  // Retry re-arms the ONE guarded load effect below — a separate unguarded
  // reload() let a stale connector's payload win after a fast switch (verify
  // finding, confirmed by test).
  const [loadTick, setLoadTick] = useState(0)
  // Saved-flash timer — cleared on unmount/connector switch (verify finding).
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Load the connector's settings once; an alive guard drops a stale response
  // if `connector` switches (or the card unmounts) before it resolves.
  useEffect(() => {
    let alive = true
    setLoading(true)
    setLoadError(false)
    setSecrets({})
    getIntegrationSettings(connector).then((s) => {
      if (!alive) return
      setSettings(s as WorkingSettings)
      setInitial(s as WorkingSettings)
    }).catch(() => {
      if (alive) setLoadError(true)
    }).finally(() => {
      if (alive) setLoading(false)
    })
    return () => {
      alive = false
      if (savedTimer.current) { clearTimeout(savedTimer.current); savedTimer.current = null }
    }
  }, [connector, loadTick])

  const spec = FIELD_SPEC[connector]
  // Only the base_url override is value-gated; every other spec field always shows.
  const hasGroups = connector === 'shiftmanager'
  const visibleSpec = spec.filter((f) => f.key !== 'base_url' || !!initial?.base_url)
  const secretKeys = visibleSpec.filter((f) => f.kind === 'secret').map((f) => f.key)
  const dirty =
    JSON.stringify(settings) !== JSON.stringify(initial) ||
    secretKeys.some((k) => secrets[k] !== undefined)

  // UX-only GUID check on the HelloFlex client id (the BE re-validates); empty is allowed.
  const clientIdValue = connector === 'helloflex' ? (settings?.client_id ?? '').trim() : ''
  const clientIdInvalid = clientIdValue !== '' && !isUuid(clientIdValue)

  // Reload after a failed load — same alive-guarded effect, new tick.
  const reload = () => setLoadTick((n) => n + 1)

  // Patch a plain (non-secret) field on the working settings object.
  const setField = (patch: Partial<WorkingSettings>) =>
    setSettings((prev) => (prev ? { ...prev, ...patch } : prev))

  // Optimistic save with revert-on-failure; secret fields only ride along when
  // dirty (typed value or explicit null) — untouched secrets never leave the client.
  const save = async () => {
    if (!settings) return
    setSaving(true)
    const previous = initial
    // The body carries ONLY the spec's writable keys + dirty secrets — never a
    // settings spread (that PUT server-derived has_*/connected_as back, and a
    // test's connected_as made Save enable itself; verify finding, confirmed).
    const body: Record<string, unknown> = {}
    visibleSpec.forEach((f) => {
      if (f.kind === 'secret') return
      // base_url is a super-admin override: an unchanged value must never ride
      // the PUT (the BE rejects a tenant PUT that carries it, 422 prohibited).
      if (f.key === 'base_url' && settings.base_url === initial?.base_url) return
      body[f.key] = (settings as unknown as Record<string, unknown>)[f.key]
    })
    secretKeys.forEach((k) => {
      const v = secrets[k]
      if (v !== undefined) body[k] = v
    })
    try {
      const next = await putIntegrationSettings(connector, body as never)
      setSettings(next as WorkingSettings)
      setInitial(next as WorkingSettings)
      setSecrets({})
      refreshHealth()
      setSaved(true)
      if (savedTimer.current) clearTimeout(savedTimer.current)
      savedTimer.current = setTimeout(() => setSaved(false), 2000)
    } catch (err) {
      setSettings(previous)
      notifyError(extractApiError(err, t('integrations.connection.saveError')))
    } finally {
      setSaving(false)
    }
  }

  // The group titles double as the per-block button names (the FIELD_SPEC carries the keys).
  const groupTitleKey = (groupId: FieldGroupId) =>
    spec.find((f) => f.group?.id === groupId)?.group?.titleKey ?? 'integrations.connection.title'

  // Loading state.
  if (loading) return <Caption as="p">{t('common.loadingShort')}</Caption>

  // Load-error state with retry.
  if (loadError || !settings) {
    return (
      <div style={{ maxWidth: 640 }}>
        <CalloutBox variant="danger">{t('integrations.connection.loadError')}</CalloutBox>
        <div style={{ marginTop: 12 }}>
          <Button variant="secondary" onClick={reload}>
            <RefreshCw size={14} />
            {t('common:error.retry')}
          </Button>
        </div>
      </div>
    )
  }

  // Success state: renders the connector's field spec + test/save actions.
  return (
    <div style={{ maxWidth: 640 }}>
      <PageTitle>{t('integrations.connection.title')}</PageTitle>
      <Caption as="p" style={{ marginTop: 2, marginBottom: 8 }}>{t('integrations.connection.subtitle')}</Caption>
      {/* Permanent connection status (HF-CONNECTION-STATUS-1): green / red with reason / grey, plus the check time. */}
      <IntegrationHealthBadge health={health} unavailable={healthUnavailable} onRetry={refreshHealth} />
      {/* HF-WEBHOOK-1: hidden until the BE row carries a webhook object. */}
      <IntegrationWebhookBlock webhook={webhook} connector={connector} onChanged={refreshHealth} />
      {/* A passed test's connected_as (hook order: whole probe, token, company) over the loaded one. Held in the
          test hook only: writing it into settings made `dirty` true and the next PUT ship a
          server-derived field (verify finding). */}
      <Caption>
        {(() => {
          const name = test.freshConnectedAs ?? settings.connected_as
          return name ? t('integrations.connection.connectedAs', { name }) : t('integrations.connection.notConnected')
        })()}
      </Caption>
      {/* ONIX G-012: a saved Shiftmanager connection is "not active yet" until a sync ran.
          SM-SYNC-STAMP-1: the stamp is this GET's own `last_synced_at` (the connection row, the
          column the dashboard reads too); only an ACTIVE row shows it, as the dashboard lists
          active rows only, so an inactive row keeps "not active yet". */}
      {connector === 'shiftmanager' && (settings.connected_as || settings.has_api_key || settings.has_auth_token) && (
        <Caption as="p" data-testid="connection-state" style={{ marginTop: 2, display: 'flex', alignItems: 'center', gap: 8 }}>
          {settings.active ? (
            <>
              <CheckCircle2 size={14} color="var(--color-success-text)" style={{ flexShrink: 0 }} aria-hidden="true" />
              <span>{t('integrations.connection.activeState')}</span>
              <span aria-hidden="true">·</span>
              <span>
                {settings.last_synced_at
                  ? t('integrations.connection.lastSyncedAt', { date: formatDateTime(settings.last_synced_at) })
                  : t('integrations.connection.noSyncYet')}
              </span>
            </>
          ) : (
            <>
              <XCircle size={14} color="var(--text-muted)" style={{ flexShrink: 0 }} aria-hidden="true" />
              <span>{t('integrations.connection.inactiveState')}</span>
              <span aria-hidden="true">·</span>
              <span>{t('integrations.connection.notActiveYet')}</span>
            </>
          )}
        </Caption>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, margin: '16px 0 20px' }}>
        <IntegrationConnectionFields visibleSpec={visibleSpec} hasGroups={hasGroups} settings={settings} secrets={secrets}
          setField={setField} setSecret={(k, v) => setSecrets((prev) => ({ ...prev, [k]: v }))}
          clientIdInvalid={clientIdInvalid} t={t}
          // SECRET-REVEAL-1: the eye only for a writer and only when this GET carries the field's hint key (an older BE shows none).
          secretReveal={(key: SecretFieldKey) => canReveal && `${key}_hint` in settings
            ? { ...secretReveal.stateOf(key), onReveal: () => secretReveal.reveal(key), onHide: () => secretReveal.hide(key) }
            : undefined}
          // SM-TEST-PER-BLOCK-1 (Danny 03-12): each Shiftmanager credential group carries its own test button + result line;
          // SM-CARD-VISIBLE-1: the server's persisted result of the block's last test paints the line until this session runs one.
          groupFooter={hasGroups ? (groupId) => (
            <ConnectionBlockTest titleKey={groupTitleKey(groupId)} outcome={test.blockResults[groupId]}
              persisted={settings.tests?.[groupId] ?? null}
              testing={test.testing === groupId} disabled={test.testing !== null || dirty}
              onTest={() => test.run(groupId)} t={t} />
          ) : undefined} />
      </div>

      {/* The probes read the SAVED credentials, so an unsaved edit disables every test button; said once. */}
      {hasGroups && dirty && <Caption as="p" style={{ marginBottom: 12 }}>{t('integrations.connection.saveBeforeTest')}</Caption>}

      {/* Single-probe connectors: one test action; success updates the connected-as line above, failure shows reason/message/correlation id. */}
      {!hasGroups && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <Button variant="secondary" onClick={() => test.run()} disabled={test.testing !== null || dirty}>
            {test.testing !== null && <Spinner size={12} />}
            {test.testing !== null ? t('integrations.connection.testing') : t('integrations.connection.test')}
          </Button>
          {dirty && <Caption>{t('integrations.connection.saveBeforeTest')}</Caption>}
        </div>
      )}

      {!hasGroups && test.result && <IntegrationTestResults result={test.result} t={t} />}
      {/* In-session stamp of the whole-connector run; the server's persistent stamps replace it when the GET carries them. */}
      {!hasGroups && test.result && test.legacyTestedAt && (
        <Caption as="p" style={{ marginBottom: 12 }}>{t('integrations.connection.testedAt', { date: formatDateTime(test.legacyTestedAt) })}</Caption>
      )}

      <div style={{ marginTop: 16 }}>
        <SaveButton onClick={save} saved={saved} disabled={saving || !dirty || clientIdInvalid}>
          {t('common.save')}
        </SaveButton>
      </div>

      {/* HF-ACTIVITY-ROWS-CARD-FE-1 (Danny 27-11): the three HelloFlex activity settings, on this card only (own save path). */}
      {connector === 'helloflex' && <HelloflexActivityCard />}
    </div>
  )
}
