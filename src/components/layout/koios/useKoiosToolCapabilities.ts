/**
 * useKoiosToolCapabilities — the ONE React Query wrapper around GET
 * /ai/koios/capabilities (KOIOS-AGENT-FE-1). Every consumer shares this cache:
 * the settings KoiosCapabilitiesCard (full payload + optimistic tool patches via
 * setQueryData) and KoiosPendingActionCard (the connection_active gate).
 * §10 note: the generated api-generated.ts only carries the 401 shape for this
 * route, so the payload below is hand-typed against the measured contract
 * (WORKLIST KOIOS-CAPABILITIES-FE-1) — the single hand-typed source, never
 * re-declared per consumer.
 */
import type { KoiosEffort } from './koiosTypes'
import { useQuery } from '@tanstack/react-query'
import api, { unwrap } from '@/lib/api'
import { canonicalToolId } from './koiosToolIds'

// One tool entry — the full measured contract (settings card needs every field).
export interface KoiosCapabilityTool {
  name: string
  label_nl: string
  kind?: string | null
  confirm_required: boolean
  enabled_for_me: boolean
  enabled_for_tenant: boolean
  default_enabled: boolean
  connection_active: boolean | null
  connection: 'whatsapp' | 'shiftmanager' | 'helloflex' | 'opencage' | 'stadia' | null
}

// One surface that Koios can assist on (chat, notes, reports, etc).
export interface KoiosSurface {
  key: string
  label_nl: string
  endpoint: string
}

// One rate limit as the backend now shapes it: a count + unit object. The
// legacy compact string ("20/min") is still accepted for older payloads.
export type KoiosRateLimit = { count: number; per: 'minute' | 'hour' | 'second' } | string

// Rate limits (e.g., { count: 20, per: 'minute' }, or legacy "20/min").
export interface KoiosLimits {
  max_tokens_per_request: number
  monthly_budget_cents: number
  warn_at_pct: number
  rate_limits: {
    chat: KoiosRateLimit
    other: KoiosRateLimit
  }
}

export interface KoiosCapabilities {
  surfaces: KoiosSurface[]
  tools: KoiosCapabilityTool[]
  limits: KoiosLimits
  models: { active_flavor: string; flavors: string[] }
  // K-147: per-chat effort scale — the tenant default and the package ceiling (CMBE 04-09:
  // KoiosCapabilitiesController::effort()); absent on older backends, then the picker hides.
  // `supported` follows the tenant's DEFAULT flavour (per model, e.g. Snel = Haiku has none);
  // `supported_by_flavor` (CMBE bundle H, name may still move) answers it per flavour.
  effort?: { supported: boolean; options: KoiosEffort[]; default: KoiosEffort; max: KoiosEffort; supported_by_flavor?: Record<string, boolean> }
}

// Shared query key — optimistic writers (the settings card's patchTool) address
// the same cache entry via queryClient.setQueryData with this key.
export const KOIOS_CAPABILITIES_QUERY_KEY = ['koios', 'capabilities'] as const

// The one fetch for this payload (unwrap peels the {data:...} envelope).
export const getKoiosCapabilities = () =>
  api.get('/ai/koios/capabilities').then(unwrap) as Promise<KoiosCapabilities>

// Deep-link hashes for a tool's backing integration — the single map (only
// WhatsApp has a confirmed settings screen today; the others speak through an
// honest title until their sections exist).
export const KOIOS_CONNECTION_HASH: Record<string, string> = { whatsapp: '#settings/whatsapp/whatsapp' }

// Shared cache read — loading/error surface so gates can render HONEST interim
// states instead of silently failing open (Opus-vondst: gate failed open).
export function useKoiosToolCapabilities() {
  const query = useQuery({
    queryKey: KOIOS_CAPABILITIES_QUERY_KEY,
    queryFn: getKoiosCapabilities,
    staleTime: 60_000,
  })
  return {
    capabilities: query.data ?? null,
    tools: query.data?.tools ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
  }
}

// Convenience: one tool's entry, or undefined while unknown. Compares canonical
// (English) ids so a still-Dutch caller id (a stored pending action, an older
// response) still finds the capability the English-id payload carries (KOIOS-EN-1
// phase B) — without this, a tool disabled for the tenant/user stayed offered.
export const findToolCapability = (tools: KoiosCapabilityTool[], name: string | undefined) =>
  name ? tools.find((t) => canonicalToolId(t.name) === canonicalToolId(name)) : undefined
