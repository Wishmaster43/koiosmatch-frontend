/**
 * API-key constants — the single source of truth for the section's enums.
 *
 * SCOPE_ENTITIES are the KoiosMatch domain objects an API key can be granted
 * access to (the "Access" tab). The backend re-enforces every scope on the API;
 * the toggles here are UX only. Labels are translated via apiKeys.scopes.<entity>.
 */

// Seed of the Access-tab rows: ExternalApiKey::ENTITIES (backend App\Models\ExternalApiKey) in its
// order, 39 entries measured 03-12. X-25: the rendered rows come from GET /api-keys/scope-entities
// (useScopeEntityLevels); this list is only the face while that hint is loading or failed, so it
// mirrors the backend list exactly and the grid does not reorder once the hint lands.
export const SCOPE_ENTITIES = [
  'candidates',
  'customers',
  'locations',
  'departments',
  'contact_persons',
  'vacancies',
  'applications',
  'orders',
  'shifts',
  'shift_schedulings',
  // Candidate dossier content scopes.
  'candidate_notes',
  'candidate_documents',
  'candidate_conversations',
  'candidate_educations',
  'candidate_references',
  'contracts',
  'documents',
  'reporting',
  // Bundle EXT (BE c71a4e4f, K-50): four partner-API modules with their own scope.
  'matches',
  'opportunities',
  'tasks',
  'call_lists',
  // EXTERNAL-API-COMPANY-USERS-1 (BE 08-09): read-only partner endpoints for the tenant's
  // company profile + locations (`company`) and its users (`users`).
  'company',
  'users',
  // Dossier content scopes of the other entities (BE ENTITIES tail; all fifteen absent on the FE until 03-12).
  'customer_documents',
  'customer_notes',
  'vacancy_documents',
  'vacancy_notes',
  'match_documents',
  'match_notes',
  'application_documents',
  'application_notes',
  'opportunity_documents',
  'opportunity_notes',
  'task_documents',
  'task_notes',
  'contact_documents',
  'contact_conversations',
  'call_list_documents',
]

// Permission level per scope. 'none' = the entity toggle is off (no access).
export const ACCESS_LEVELS = ['read', 'read_write']

// Key types mirror the SM model: one 'primary' key per tenant, others 'additional'.
export const KEY_TYPES = ['primary', 'additional']

// Shorten a GUID for the dense list column ("abcd…wxyz") without losing identity.
export function shortGuid(guid) {
  if (!guid || typeof guid !== 'string') return '—'
  return guid.length <= 16 ? guid : `${guid.slice(0, 8)}…${guid.slice(-6)}`
}

// Light client-side check for an IPv4/IPv6 address or CIDR block. UX only — the
// backend is the authority on what it accepts.
export function isValidIpOrCidr(value) {
  const v = String(value).trim()
  if (!v) return false
  const ipv4 = /^(\d{1,3})(\.\d{1,3}){3}(\/(3[0-2]|[12]?\d))?$/
  const ipv6 = /^[0-9a-fA-F:]+(\/(12[0-8]|1[01]\d|\d{1,2}))?$/
  if (ipv4.test(v)) {
    return v.split('/')[0].split('.').every(n => Number(n) >= 0 && Number(n) <= 255)
  }
  return ipv6.test(v) && v.includes(':')
}
