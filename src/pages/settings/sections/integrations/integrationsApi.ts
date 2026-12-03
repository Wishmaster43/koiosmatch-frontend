/**
 * integrationsApi — typed client for the Shiftmanager / HelloFlex / Werkzoeken
 * integration settings (INTEGRATIONS-SETTINGS-1). The routes are typed in
 * src/types/api-generated.ts (request shapes only, no 2xx schema), so
 * every response shape below is hand-written against
 * koiosmatch-api/docs/contract/INTEGRATIONS-CONTRACT.md (CLAUDE.md §10 type-gen
 * rule: hand-write what the generated spec doesn't cover).
 */
import api, { unwrap, unwrapList } from '@/lib/api'
import { withIdempotencyKey } from '@/lib/idempotency'
import type { operations } from '@/types/api-generated'

// The three supported connectors (contract §1).
export type ConnectorId = 'shiftmanager' | 'helloflex' | 'werkzoeken'

// Per-connector GET /integrations/{connector}/settings shapes (contract §2).
// SM-CREDS-2 (CONTRACT-CHANGELOG.md): Shiftmanager carries TWO credential sets —
// the tenant API (subdomain + api_key, Bearer) and the open API (company +
// auth_token). `subdomain`/`company`/`has_auth_token` stay optional in the type; the BE always sends them.
// SM-CARD-VISIBLE-1 (BE b46c1697c, IntegrationSettingsStore::blockTest): the persisted result of the last test of ONE
// Shiftmanager credential block, written by every probe and cleared by a credential save; null while never tested.
// Hand-written: the spec carries no 2xx schema for the settings GET.
export interface BlockTestRecord {
  tested_at: string
  ok: boolean
  reason_code?: TestReasonCode | null
  connected_as?: string | null
}

export interface ShiftmanagerSettings {
  two_way: boolean
  subdomain?: string | null
  base_url: string | null
  has_api_key: boolean
  company?: string | null
  has_auth_token?: boolean
  connected_as: string | null
  // SM-SYNC-STAMP-1: the connection row's own state (SmCredentials::read, PlanningConnection
  // `active` + `last_synced_at`, the column the dashboard's sync_sources reads too). Hand-written:
  // the spec carries no 2xx schema for this GET.
  active?: boolean
  last_synced_at?: string | null
  // SM-CARD-VISIBLE-1 (SmCredentials.php:56-66): the last four characters of a stored secret (null when empty, shorter
  // than twelve characters, or for a caller without settings.update) and the persisted per-block test results.
  // Read-only: the PUT shape is unchanged and never carries them back.
  api_key_hint?: string | null
  auth_token_hint?: string | null
  tests?: { token_api: BlockTestRecord | null; company_api: BlockTestRecord | null }
}

export interface HelloflexSettings {
  two_way: boolean
  environment: 'uat' | 'live'
  client_id: string | null
  has_client_secret: boolean
  connected_as: string | null
  // SM-CARD-VISIBLE-1 (IntegrationController::settingsFor): the client secret's last four characters, writers only.
  client_secret_hint?: string | null
}

export interface WerkzoekenSettings {
  two_way: boolean
  has_api_key: boolean
  connected_as: string | null
  // SM-CARD-VISIBLE-1: the API key's last four characters, writers only.
  api_key_hint?: string | null
}

// SECRET-REVEAL-1: the secret fields a connector can reveal (BE IntegrationSecretReveal: api_key and auth_token for
// Shiftmanager, client_secret for HelloFlex, api_key for Werkzoeken); the path parameter of the reveal route.
export type SecretFieldKey = 'api_key' | 'auth_token' | 'client_secret'

// Maps a connector id to its settings shape, so callers get the right type.
export interface ConnectorSettingsMap {
  shiftmanager: ShiftmanagerSettings
  helloflex: HelloflexSettings
  werkzoeken: WerkzoekenSettings
}

// PUT body = the GET shape plus optional write-only secret fields. Absent or
// '' leaves the secret unchanged; explicit null clears it (contract §2, PUT).
export type ConnectorSettingsUpdate<C extends ConnectorId> = ConnectorSettingsMap[C] &
  (C extends 'shiftmanager'
    ? { api_key?: string | null; auth_token?: string | null }
    : C extends 'helloflex'
      ? { client_secret?: string | null }
      : { api_key?: string | null })

// POST /integrations/{connector}/test result shapes (contract §2).
export type TestReasonCode =
  | 'auth_failed'
  | 'unreachable'
  | 'timeout'
  | 'rate_limited'
  | 'invalid_config'
  | 'scope_missing'
  | 'not_configured'
  | 'not_found'
  | 'limit_reached'
  | 'unexpected'

export interface TestSuccess {
  ok: true
  connected_as: string
  details: Record<string, unknown>
}

export interface TestFailure {
  ok: false
  reason_code: TestReasonCode
  message: string
  correlation_id: string
}

// SM-CREDS-2: one outcome per credential set, tested separately. `not_configured`
// is a new reason (the company API's credentials were never filled in).
export interface DualTestOutcome {
  ok: boolean
  connected_as?: string
  message?: string
  reason_code?: TestReasonCode
}

export interface DualTestResult {
  ok: boolean
  results: { token_api: DualTestOutcome; company_api: DualTestOutcome }
  correlation_id?: string
}

// TEST-200-1 (BE b46c1697c, IntegrationController::test): EVERY probe outcome is a 200 whose body says
// ok true (TestSuccess) or ok false (TestFailure, as `limit_reached` always did); Shiftmanager answers the
// dual `results` shape next to it. A 422 is request validation only (a foreign or invalid `block`).
export type TestResult = TestSuccess | TestFailure | DualTestResult

// A single tenant mapping row (contract "Mappings").
export interface MappingRow {
  id: string
  connector: ConnectorId
  domain: string
  koios_value: string
  external_value: string
  is_default: boolean
}

// Fields accepted on create; is_default is optional (contract defaults it).
export interface CreateMappingBody {
  domain: string
  koios_value: string
  external_value: string
  is_default?: boolean
}

// Partial update — any subset of the create fields.
export type UpdateMappingBody = Partial<CreateMappingBody>

// One row of GET /integrations — the per-connector summary for the group
// (always served, enabled=false when the module is off; never secrets).
export interface IntegrationSummary {
  connector: ConnectorId
  enabled: boolean
  configured: boolean
  two_way: boolean
  connected_as: string | null
  last_sync_at: string | null
  // HF-CONNECTION-STATUS-1 (BE e05628ddd): ok | unknown (never probed) | a failure code; hand-written,
  // the spec carries no 2xx schema. `health_error` is sent by the BE (IntegrationController).
  health: 'ok' | 'unknown' | 'auth_failed' | 'invalid_config' | 'unreachable' | 'timeout' | 'error'
  health_error?: string | null
  health_error_message?: string | null
  health_checked_at?: string | null
  // HF-WEBHOOK-1 (BE 75223afc8): `{registered, last_received_at}` on the helloflex row, null on the other connectors;
  // `paused` is not sent today and stays optional for the block's warning tone. Hand-written, the spec has no 2xx schema.
  webhook?: { registered: boolean; last_received_at: string | null; paused?: boolean } | null
}

// Fetch the connector list (contract §2, GET /api/integrations).
export async function getIntegrations(): Promise<IntegrationSummary[]> {
  const res = await api.get('/integrations')
  return unwrapList<IntegrationSummary>(res).rows
}

// Fetch a connector's current settings.
export async function getIntegrationSettings<C extends ConnectorId>(
  connector: C,
): Promise<ConnectorSettingsMap[C]> {
  const res = await api.get(`/integrations/${connector}/settings`)
  return unwrap<ConnectorSettingsMap[C]>(res)
}

// Persist a connector's settings. Sends the body exactly as given — no field
// invention or stripping — so callers control secret write/leave/clear intent.
export async function putIntegrationSettings<C extends ConnectorId>(
  connector: C,
  body: ConnectorSettingsUpdate<C>,
): Promise<ConnectorSettingsMap[C]> {
  const res = await api.put(`/integrations/${connector}/settings`, body)
  return unwrap<ConnectorSettingsMap[C]>(res)
}

// SM-TEST-PER-BLOCK-1 (Danny 03-12): the Shiftmanager card tests each credential block behind its own button.
// The body is the spec's own shape (operations.postIntegrationsConnectorTest, §10): `block` names the one
// credential block to probe, absent = the whole card (BE IntegrationTestRequest.php, Shiftmanager only).
type TestBody = NonNullable<operations['postIntegrationsConnectorTest']['requestBody']>['content']['application/json']
export type SmTestBlock = NonNullable<TestBody['block']>

// Trigger a live connection test. TEST-200-1: the answer is always a 200 whose `ok` tells the outcome, so the
// resolved body IS the result for every probe outcome; only a request-level refusal still throws (403 module or
// permission, 404 connector, 422 block validation, 429: the route has its own 10-a-minute throttle bucket).
// quietStatuses: the throttle is a caller-rendered outcome, so the A-7 dev guard must not double it with a toast.
// IDEMP-KEY-BODYLESS-1: a click-triggered connection test gets a per-submit key.
export async function testIntegration(connector: ConnectorId, block?: SmTestBlock): Promise<TestResult> {
  const body: TestBody | undefined = block ? { block } : undefined
  const res = await api.post(`/integrations/${connector}/test`, body, withIdempotencyKey({ quietStatuses: [429] }))
  return unwrap<TestResult>(res)
}

// SECRET-REVEAL-1 (BE b46c1697c, IntegrationController::revealSecret, routes/api/tenant/integrations.php:59): show ONE
// stored secret on an explicit click. GET /integrations/{connector}/secrets/{field} (settings.update, ten a minute in its
// own bucket, one audit row per call that never carries the value): 200 `{value}` once; 403 (permission or module), 404
// `secret_not_found` (a field the connector lacks or that is empty) and 429 are rendered by the caller, so they stay quiet
// for the dev guard. The route is typed in the spec (operations.getIntegrationsConnectorSecretsField, path params only);
// the 200 body is hand-written (no 2xx schema). The value is returned to the caller and nowhere else: never logged.
export async function revealIntegrationSecret(connector: ConnectorId, field: SecretFieldKey): Promise<string> {
  const res = await api.get(`/integrations/${connector}/secrets/${field}`, { quietStatuses: [403, 404, 429] })
  return unwrap<{ value: string }>(res).value
}

// List mappings for one connector + domain.
export async function listMappings(
  connector: ConnectorId,
  domain: string,
): Promise<MappingRow[]> {
  const res = await api.get(`/integrations/${connector}/mappings`, { params: { domain } })
  return unwrapList<MappingRow>(res).rows
}

// Create a mapping row. 422 on duplicate (domain, koios_value) — thrown as-is.
export async function createMapping(
  connector: ConnectorId,
  body: CreateMappingBody,
): Promise<MappingRow> {
  const res = await api.post(`/integrations/${connector}/mappings`, body, { quietStatuses: [422] })
  return unwrap<MappingRow>(res)
}

// Partially update a mapping row.
export async function updateMapping(
  connector: ConnectorId,
  id: string,
  body: UpdateMappingBody,
): Promise<MappingRow> {
  const res = await api.put(`/integrations/${connector}/mappings/${id}`, body, { quietStatuses: [422] })
  return unwrap<MappingRow>(res)
}

// Delete a mapping row. Always allowed in v1 (contract: a later sync missing a
// mapping fails visibly on that row, never silently picks a default).
export async function deleteMapping(connector: ConnectorId, id: string): Promise<void> {
  await api.delete(`/integrations/${connector}/mappings/${id}`)
}

// HF-WEBHOOK-FE-1: HelloFlex webhook registration status. Hand-written, the spec has no 2xx schema.
export interface HelloflexWebhookStatus {
  registered: boolean
  registration_id: string | null
  filters: string[]
  last_received_at: string | null
  verified_at: string | null
}

// Fetch the HelloFlex webhook registration status.
export async function getHelloflexWebhookStatus(): Promise<HelloflexWebhookStatus> {
  const res = await api.get('/integrations/helloflex/webhook')
  return unwrap<HelloflexWebhookStatus>(res)
}

// Register (or rotate: the BE retires every previous registration) the HelloFlex webhook.
export async function registerHelloflexWebhook(): Promise<HelloflexWebhookStatus> {
  const res = await api.post('/integrations/helloflex/webhook', undefined, { quietStatuses: [409, 422], timeout: 120000 })
  return unwrap<HelloflexWebhookStatus>(res)
}

// Unregister the HelloFlex webhook at HelloFlex and drop the local row.
export async function unregisterHelloflexWebhook(): Promise<void> {
  await api.delete('/integrations/helloflex/webhook', { quietStatuses: [409, 422], timeout: 120000 })
}
