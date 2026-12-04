/* eslint-disable react-refresh/only-export-components -- a context module exports its provider and its hooks together by design (§2: contexts live in context/); moving the hooks would change every consumer import for a dev-only HMR nicety */
import { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import api from '../lib/api'
import { sortActiveRows, makeMetaResolver } from '../lib/lookupUtils'
import { translateSeedList } from '../lib/lookupSeedI18n'
import { useBureauScope } from './auth/useBureauScope'

/**
 * LookupsContext — the tenant-configurable candidate lookups.
 *
 * Three separate layers (a mature flex-staffing ATS keeps these apart):
 *   1. candidateTypes — contract form, MULTI-value per candidate (oproepkracht,
 *      zzp, payroll, uitzend, detachering, demand). Rarely changes.
 *   2. funnelTypes    — application pipeline phase, single value PER APPLICATION
 *      (applied → invited/intake → proposal → hired → rejected). Lives on the
 *      application; on the candidate only as read-only chips (move = B-10/C-10).
 *   3. statuses       — person lifecycle, single value with a colour
 *      (lead → candidate → placed → inactive). Driven by funnel automation
 *      (hired → placed); availability (sick/leave) is a separate axis.
 *
 * These are NOT hardcoded enums: each tenant configures the values/labels/colours
 * in Settings. The defaults below are the seed shipped for new tenants and the
 * fallback while the API call is in flight / before the backend is ready.
 *
 * Backend contract: GET /settings/candidate-lookups
 *   → { candidate_types: Item[], funnel_types: Item[], statuses: Item[] }
 *   Item = { value, label, color?, order?, active? }
 */

// One configurable lookup row. Flag semantics (§3B — flag-driven, never label-matched):
// statuses carry requires_match/requires_reason/expects_return_date; statuses + funnel
// carry is_applicant; funnel carries requires_appointment. Index signature keeps it
// structurally compatible with the shared LookupOption.
export interface LookupItem {
  value: string; label: string; color: string
  is_applicant?: boolean; requires_appointment?: boolean; is_default?: boolean
  requires_match?: boolean; requires_reason?: boolean; expects_return_date?: boolean; is_blacklist?: boolean
  // Funnel-only bucket flags (LookupItemResource): is_match drives the "matched" bucket,
  // is_rejected the "rejected" bucket — at most one stage carries each (backend singleton
  // guard). Carried through so applications never fall back to hardcoded 'hired'/'rejected'
  // slug checks (A1 — the funnel-flags root-cause fix, 2026-07-15).
  is_match?: boolean; is_rejected?: boolean
  // MATCH-SOORT-1: a Contractvorm (candidateTypes) row flagged with this shows the
  // match popup's CONTRACTREGELS section — flag-driven, never a hardcoded slug.
  has_contract_lines?: boolean
  // MATCH-KLANTLOOS-1: a Contractvorm row flagged with this drives a klant-loos
  // match (no customer/location/department/contact; branch_id required instead) —
  // read from the same candidateTypes lookup, never a hardcoded slug.
  customer_not_applicable?: boolean
  // PROPOSE-STAGE-FLAG-1 (verified live 2026-07-27): the funnel row that represents
  // "proposed to the customer" now carries is_proposal, so the proposal stage
  // resolves by flag rather than the literal 'proposal' slug — a tenant may rename it.
  is_proposal?: boolean
  [k: string]: unknown
}

interface LookupsValue {
  candidateTypes: LookupItem[]
  phases: LookupItem[]
  funnelTypes: LookupItem[]
  statuses: LookupItem[]
  availability: LookupItem[]
  loading: boolean
  // Re-runs the lookups GET on the current scope; keeps current data until the response lands.
  reload: () => void
  typeMeta: (v?: string | null) => LookupItem
  phaseMeta: (v?: string | null) => LookupItem
  funnelMeta: (v?: string | null) => LookupItem
  statusMeta: (v?: string | null) => LookupItem
  availabilityMeta: (v?: string | null) => LookupItem
}

// ── Seed defaults ───────────────────────────────────────────────────────────

// Slugs are English/stable (they match the backend); labels/colours are
// per-tenant configurable and normally come from GET /settings/candidate-lookups.
/* eslint-disable no-restricted-syntax -- seed DATA hex mirroring the backend seed, not UI styling */
const DEFAULT_CANDIDATE_TYPES: LookupItem[] = [
  { value: 'on_call',     label: 'Oproepkracht',  color: '#6E8FD6' },
  { value: 'freelance',   label: 'ZZP',           color: '#5FB0AC' },
  { value: 'payroll',     label: 'Payroll',       color: '#A98AD1' },
  { value: 'temp_agency', label: 'Uitzendkracht', color: '#DDA071' },
  { value: 'secondment',  label: 'Detachering',   color: '#6FA8C4' },
  // Flex services carry per-function candidate contracts (Danny's vlagbesluit 14-08,
  // BE commit 03ed1894): the ONLY seeded form with has_contract_lines.
  { value: 'flex_services', label: 'Flex-diensten', color: '#79B58E', has_contract_lines: true },
  { value: 'on_demand',   label: 'Demand',        color: '#C98BBA' },
]
/* eslint-enable no-restricted-syntax */

// Phase = relationship lifecycle (single value), seed Lead → Candidate. NEW axis
// (model v2, split out of the old "status"). Lead → Candidate via automation.
/* eslint-disable no-restricted-syntax -- seed DATA hex mirroring the backend seed, not UI styling */
const DEFAULT_PHASES: LookupItem[] = [
  { value: 'lead',      label: 'Lead',      color: '#94A3B8', is_default: true },
  { value: 'candidate', label: 'Kandidaat', color: '#79B58E' },
]
/* eslint-enable no-restricted-syntax */

// Application pipeline (per application). `invited` is the intake stage that
// carries `requires_appointment` once configured (see §3B / C-22). `hired` carries
// is_match (drives the "matched" bucket + side-effects) and `rejected` carries
// is_rejected (drives the "rejected" bucket) — never matched/detected by the literal
// key elsewhere (A1); a tenant may rename either slug and the flag still resolves.
/* eslint-disable no-restricted-syntax -- seed DATA hex mirroring the backend seed, not UI styling */
export const DEFAULT_FUNNEL_TYPES: LookupItem[] = [
  { value: 'applied',  label: 'Gesolliciteerd',     color: '#94A3B8' },
  { value: 'invited',  label: 'Uitgenodigd/Intake', color: '#8C86D9', requires_appointment: true },
  { value: 'proposal', label: 'Voorgesteld',        color: '#6FA8C4', is_proposal: true },
  { value: 'hired',    label: 'Aangenomen',         color: '#79B58E', is_match: true },
  { value: 'rejected', label: 'Afgewezen',          color: '#D98A8A', is_rejected: true },
]
/* eslint-enable no-restricted-syntax */

// Deployability / "status" (single value), model v2 (decision 2026-06-29): "can I
// deploy them now?". Absorbs the old availability axis. `placed` requires a linked
// Match; `blacklist` is a status value (not a separate flag) that asks for a reason.
// Lead/Candidate moved to PHASES.
/* eslint-disable no-restricted-syntax -- seed DATA hex mirroring the backend seed, not UI styling */
export const DEFAULT_STATUSES: LookupItem[] = [
  { value: 'available',   label: 'Beschikbaar',      color: '#79B58E' },
  { value: 'placed',      label: 'Geplaatst',        color: '#6E8FD6', requires_match: true },
  // Flags MUST mirror the backend guard (CandidateStatusGuard): sick/leave also require
  // a reason — a seed without it races the lookups fetch into a reason-less PATCH → 422
  // (caught by the cookie-mode smoke on the slower proxy, 2026-07-04).
  { value: 'unavailable', label: 'Niet beschikbaar', color: '#C9AC64', requires_reason: true, expects_return_date: true },
  { value: 'sick',        label: 'Ziek',             color: '#D98A8A', requires_reason: true, expects_return_date: true },
  { value: 'leave',       label: 'Verlof',           color: '#6FA8C4', requires_reason: true, expects_return_date: true },
  { value: 'blacklist',   label: 'Blacklist',        color: '#D14B4B', requires_reason: true, is_blacklist: true },
]
/* eslint-enable no-restricted-syntax */

// Availability is a SEPARATE axis from the lifecycle status (a candidate can be
// "Sollicitant" and "Ziek" at once). Backed by /availability-options.
/* eslint-disable no-restricted-syntax -- seed DATA hex mirroring the backend seed, not UI styling */
const DEFAULT_AVAILABILITY: LookupItem[] = [
  { value: 'available',   label: 'Available',   color: '#79B58E' },
  { value: 'unavailable', label: 'Unavailable', color: '#8A94A6' },
  { value: 'sick',        label: 'Sick',         color: '#D98A8A' },
  { value: 'leave',       label: 'Leave',        color: '#6FA8C4' },
]
/* eslint-enable no-restricted-syntax */

// Normalise a raw API list: keep active items, sort by order, fall back to seed.
// ALL flag fields are carried through (§3B — flag-driven): is_applicant + funnel's
// requires_appointment (previously dropped here, breaking intake detection) alongside
// the status flags, so behaviour never falls back to matching hardcoded value keys.
function normalize(raw: unknown, fallback: LookupItem[]): LookupItem[] {
  if (!Array.isArray(raw) || raw.length === 0) return fallback
  // Flag resolution: an explicit API boolean wins; when the API OMITS the key entirely
  // (LookupItemResource doesn't emit requires_reason/requires_match/expects_return_date yet —
  // STATUS-1), fall back to the seed flags by value. Without this, "unavailable/sick/leave/
  // blacklist" lost their reason/return-date prompt → bare PATCH → 422 (2026-07-03).
  const flag = (it: Record<string, unknown>, key: keyof LookupItem): boolean => {
    if (typeof it[key] === 'boolean') return it[key] as boolean
    const seed = fallback.find(f => f.value === String(it.value))
    return seed?.[key] === true
  }
  return sortActiveRows(raw)
    // eslint-disable-next-line no-restricted-syntax -- DATA fallback, not a UI colour choice
    .map(it => ({ value: String(it.value), label: String(it.label ?? it.value), color: (it.color as string) ?? '#6B7280',
      // icon travels with the lookup (BE wave 2, 13-08) — dropping it here was the
      // dead seam that kept status icons out of every consumer (control round).
      icon: typeof it.icon === 'string' && it.icon ? it.icon : undefined,
      requires_reason: flag(it, 'requires_reason'),
      requires_match: flag(it, 'requires_match'),
      expects_return_date: flag(it, 'expects_return_date'),
      is_applicant: flag(it, 'is_applicant'),
      requires_appointment: flag(it, 'requires_appointment'),
      is_blacklist: flag(it, 'is_blacklist'),
      is_match: flag(it, 'is_match'),
      is_rejected: flag(it, 'is_rejected'),
      // PROPOSE-STAGE-FLAG-1: same flag-resolution pattern as is_match/is_rejected.
      is_proposal: flag(it, 'is_proposal'),
      is_default: flag(it, 'is_default'),
      // K-281 repair pass 3 (Opus find): these two candidateTypes-only flags were
      // NEVER whitelisted here, so typeMeta(...)?.customer_not_applicable/
      // has_contract_lines was always undefined on a REAL tenant fetch (only the
      // seed fallback ever carried them) — silently breaking MATCH-KLANTLOOS-1
      // (useMatchForm.ts) and MATCH-SOORT-1's CONTRACTREGELS gate, and letting the
      // MatchClientRow pencil render (then 422) on a klant-loos match.
      has_contract_lines: flag(it, 'has_contract_lines'),
      customer_not_applicable: flag(it, 'customer_not_applicable') }))
}

// Translate the AVAILABILITY seed's labels through i18n — this axis has no
// lookupSeedCatalogue entry (C-39: folded into the status axis, kept here only
// as a frozen seed that never fetches), so it stays on its own local key lookup
// rather than the shared translateSeedList helper.
function translateSeedLabels(t: TFunction, lookupName: string, items: LookupItem[]): LookupItem[] {
  return items.map(it => ({ ...it, label: t(`lookupSeeds.${lookupName}.${it.value}`) }))
}

const LookupsContext = createContext<LookupsValue | null>(null)

// Loads the tenant's candidate lookups once a session exists (login/tenant-switch), keeping the seed defaults meanwhile so the UI never renders empty pickers pre-login or on failure.
export function LookupsProvider({ children }: { children: ReactNode }) {
  const { t, i18n } = useTranslation('common')
  const [candidateTypesRaw, setCandidateTypes] = useState<LookupItem[]>(DEFAULT_CANDIDATE_TYPES)
  const [phasesRaw,         setPhases]         = useState<LookupItem[]>(DEFAULT_PHASES)
  const [funnelTypesRaw,    setFunnelTypes]    = useState<LookupItem[]>(DEFAULT_FUNNEL_TYPES)
  const [statusesRaw,       setStatuses]       = useState<LookupItem[]>(DEFAULT_STATUSES)
  const [availabilityRaw] = useState<LookupItem[]>(DEFAULT_AVAILABILITY)
  const [loading,        setLoading]        = useState(true)
  // Bumped by reload() so the fetch effect runs again.
  const [reloadTick, setReloadTick] = useState(0)
  const reload = useCallback(() => setReloadTick(n => n + 1), [])
  // The shared bureau gate (TENANT-GATE-FE-1): keep the seeds before login and before the bureau
  // pick, reload per login / pick / tenant switch.
  const { ready, scopeKey } = useBureauScope()

  useEffect(() => {
    if (!ready) { setLoading(false); return }
    // Alive guard: a response from a previous session/tenant must not overwrite the new tenant's lookups after an in-SPA 401/re-login (§8 AVG isolation).
    let alive = true
    api.get('/settings/candidate-lookups?active=1')
      .then(res => {
        if (!alive) return
        const d = res.data ?? {}
        setCandidateTypes(normalize(d.candidate_types, DEFAULT_CANDIDATE_TYPES))
        setPhases(normalize(d.phases, DEFAULT_PHASES))
        setFunnelTypes(normalize(d.funnel_types, DEFAULT_FUNNEL_TYPES))
        setStatuses(normalize(d.statuses, DEFAULT_STATUSES))
      })
      .catch(() => {})
      .finally(() => { if (alive) setLoading(false) })
    // C-39: availability was merged into the status axis (v2) and the
    // /availability-options endpoint was removed backend-side — keep the seed
    // default and stop fetching (kills the 404). Full removal of the axis is C-39.
    return () => { alive = false }
  }, [ready, scopeKey, reloadTick])

  // Seeded defaults render in the user language; a tenant value stays as typed (LOOKUP-I18N-1).
  const candidateTypes = useMemo(() => translateSeedList(t, 'candidateTypes', candidateTypesRaw, i18n), [candidateTypesRaw, t, i18n])
  // Same seed-or-tenant-value translation as candidateTypes above, for phases.
  const phases         = useMemo(() => translateSeedList(t, 'phases', phasesRaw, i18n), [phasesRaw, t, i18n])
  // Same translation, for funnel types.
  const funnelTypes    = useMemo(() => translateSeedList(t, 'funnelTypes', funnelTypesRaw, i18n), [funnelTypesRaw, t, i18n])
  const statuses       = useMemo(() => translateSeedList(t, 'statuses', statusesRaw, i18n), [statusesRaw, t, i18n])
  // Availability never fetches (C-39 below) and has no seed-catalogue entry — always the
  // seed, always translated through its own local key lookup.
  const availability   = useMemo(() => translateSeedLabels(t, 'availability', availabilityRaw), [availabilityRaw, t])

  // value → item helpers (with a neutral fallback so the UI never crashes).
  // eslint-disable-next-line no-restricted-syntax -- DATA fallback, not a UI colour choice
  const typeMeta   = makeMetaResolver(candidateTypes, '#6B7280')
  // eslint-disable-next-line no-restricted-syntax -- DATA fallback, not a UI colour choice
  const phaseMeta  = makeMetaResolver(phases, '#9CA3AF')
  // eslint-disable-next-line no-restricted-syntax -- DATA fallback, not a UI colour choice
  const funnelMeta = makeMetaResolver(funnelTypes, '#6B7280')
  // eslint-disable-next-line no-restricted-syntax -- DATA fallback, not a UI colour choice
  const statusMeta = makeMetaResolver(statuses, '#9CA3AF')
  // eslint-disable-next-line no-restricted-syntax -- DATA fallback, not a UI colour choice
  const availabilityMeta = makeMetaResolver(availability, '#9CA3AF')

  const value: LookupsValue = {
    candidateTypes, phases, funnelTypes, statuses, availability, loading, reload,
    typeMeta, phaseMeta, funnelMeta, statusMeta, availabilityMeta,
  }

  return <LookupsContext.Provider value={value}>{children}</LookupsContext.Provider>
}

// Reads the shared lookups context; throws early if called outside LookupsProvider so a missing wrapper fails loudly instead of returning silently wrong data.
export function useLookups(): LookupsValue {
  const ctx = useContext(LookupsContext)
  if (!ctx) throw new Error('useLookups must be used within a LookupsProvider')
  return ctx
}

// Tolerant read for SHARED leaves that also render outside the provider (unit-tested
// drawer tabs, pop-outs): null instead of a throw, so the leaf degrades to raw values.
export function useLookupsOptional(): LookupsValue | null {
  return useContext(LookupsContext)
}
