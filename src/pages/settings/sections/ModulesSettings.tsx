/**
 * ModulesSettings — super-admin, per-tenant configuration (Super Admin tab).
 * Picks the base package (Core / Pro / Enterprise) + toggles add-ons (reporting / AI
 * planner / planning); writes { package, addons } to PUT /tenant-modules. Connectors
 * live under Integrations → Apps; super-admin-only, the backend re-checks. Model
 * besloten 2026-06-23 (memory `project-pricing-model`) — legacy package strings are
 * normalised to the new tier for display until the backend sends {package, addons}.
 */
import { useState, useEffect, useRef } from 'react'
import SubTabBar from '@/components/drawer/SubTabBar'
import { useTranslation } from 'react-i18next'
import { Check, Save, Package, Rocket, Crown, BarChart2, CalendarDays } from 'lucide-react'
// Real brand logos for the reporting add-ons (local assets, §7 CSP).
import shiftmanagerLogo from '@/assets/integrations/shiftmanager.png'
import helloflexLogo from '@/assets/integrations/helloflex.png'
import api from '@/lib/api'
import { notifyError } from '@/lib/notify'
import { useAuth } from '@/context/AuthContext'
import SegmentedControl from '@/components/ui/SegmentedControl'
import Spinner from '@/components/ui/Spinner'
import Toggle from '@/components/ui/Toggle'
import SaveButton from '@/components/ui/SaveButton'
import ErrorBanner from '@/components/ui/ErrorBanner'
import { useQueryClient } from '@tanstack/react-query'
import { GroupLabel, Caption, PageSubtitle, BodyText } from '@/components/ui/typography'
import PlatformPricingCard from './PlatformPricingCard'
import BillingBudgetsCard from './BillingBudgetsCard'
import BillingUsersCard from './BillingUsersCard'
import BillingTiersCard from './tiers/BillingTiersCard'
import { useTimedFlag } from '@/hooks/useTimedFlag'

// Sub-tab ids for the SubTabBar switcher below.
type ModulesSubTab = 'pricing' | 'tiers' | 'budgets' | 'package' | 'users'

// Base package option ("size bar" cards) / add-on toggle row.
interface PackageOption { id: string; name: string; Icon: typeof Package; }
// Add-on rows carry only an id and an icon: name/desc are i18n keys (modules.addon.<id> / modules.addonDesc.<id>).
interface AddonOption { id: string; Icon?: typeof BarChart2; image?: string; comingSoon?: boolean }

// Base packages (the "size bar"). `desc` lists what each adds over the previous one.
const PACKAGES: PackageOption[] = [
  { id: 'core',       name: 'Koios Core',       Icon: Package },
  { id: 'pro',        name: 'Koios Pro',        Icon: Rocket },
  { id: 'enterprise', name: 'Koios Enterprise', Icon: Crown },
]

// Add-ons (toggle on top of any tier). Each id maps 1:1 to a module key the backend must
// surface in tenant.modules (/auth/me) so the UI gate (lib/access.ts) can hide/show it.
// 'sm_ai' (Shiftmanager AI Planner) is retired (Danny 2026-07-02): no distinct surface, so it
// is no longer offered here — legacy tenants keep working (it still resolves to shiftmanager).
// MODULES-ICONS-1 (Danny 23-07): every row carries an icon — the reporting add-ons show the REAL brand logo of the system they report on.
// Addon names and descriptions are read from i18n via modules.addon.{id} and modules.addonDesc.{id} keys.
const ADDONS: AddonOption[] = [
  { id: 'reports', Icon: BarChart2 },
  { id: 'sm', image: shiftmanagerLogo },
  { id: 'hf', image: helloflexLogo },
  { id: 'plan', Icon: CalendarDays },
]

// Legacy package string → new base tier (display only; the backend sends {package, addons}
// once migrated, and that wins). Keeps the UI sensible for not-yet-migrated tenants.
const LEGACY_TO_TIER: Record<string, string> = {
  core: 'core', pro: 'pro', enterprise: 'enterprise',
  ats_crm: 'core', ats_crm_planning: 'core',
  reporting_sm: 'core', reporting_hf: 'core', reporting_sm_hf: 'core',
  reporting_shiftmanager: 'core', reporting_helloflex: 'core',
  ats_crm_ai: 'pro', ats_crm_aiagents: 'pro', ats_crm_ai_planning: 'pro',
  reporting_sm_ai: 'pro', reporting_hf_ai: 'pro', reporting_sm_hf_ai: 'pro',
  ats_crm_workflows: 'enterprise', connect: 'enterprise',
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join()

// Super-admin tenant module config: base package + add-ons, plus the platform
// pricing/tiers/budgets/users sub-tabs.
export default function ModulesSettings() {
  const { t } = useTranslation('settings')
  const auth = useAuth()
  const queryClient = useQueryClient()
  const activeTenant = auth?.activeTenant
  const refreshUser = auth?.refreshUser
  const [pkg,     setPkg]     = useState('core')
  const [addons,  setAddons]  = useState<string[]>([])
  const [savedAt, setSavedAt] = useState<{ pkg: string; addons: string[] }>({ pkg: 'core', addons: [] }) // last-saved snapshot
  // MODULES-SUBTABS-1: which of the sub-tab groups is on screen.
  const [subTab, setSubTab] = useState<ModulesSubTab>('pricing')
  const [loading, setLoading] = useState(true)
  const [saving,  setSaving]  = useState(false)
  const [savedOk, flashSavedOk] = useTimedFlag(2500)
  const [loadError, setLoadError] = useState(false)
  // A failed focus refetch (the screen keeps its last data, so it is a banner, not the full error state).
  const [refreshError, setRefreshError] = useState(false)
  const [isLegacy, setIsLegacy] = useState(false) // Package is null (legacy tenant)

  // Load the tenant's current package + add-ons. An alive guard stops a stale
  // response from a previous tenant overwriting a newer one (fast super-admin switch).
  useEffect(() => {
    if (!activeTenant?.id) return
    let alive = true
    setLoading(true)
    setLoadError(false)
    api.get('/tenant-modules', { params: { tenant_id: activeTenant.id } })
      .then(res => {
        if (!alive) return
        const tier = LEGACY_TO_TIER[res.data?.package] ?? 'core'
        const ad   = Array.isArray(res.data?.addons) ? res.data.addons : []
        const legacy = !res.data?.package // Mark as legacy if package is null
        setPkg(tier); setAddons(ad); setSavedAt({ pkg: tier, addons: ad }); setIsLegacy(legacy)
      })
      .catch(() => { if (alive) setLoadError(true) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [activeTenant?.id])

  const hasChange = pkg !== savedAt.pkg || !sameSet(addons, savedAt.addons)

  // Re-sync on window focus so a long-open tab never shows stale toggles (a reseed or a colleague's change) — but never clobber the admin's unsaved edits.
  const stateRef = useRef({ pkg, addons, savedAt })
  // Keep a ref mirror of the latest state so the focus handler below can read it without becoming its dependency.
  useEffect(() => { stateRef.current = { pkg, addons, savedAt } }, [pkg, addons, savedAt])
  // Add a window-focus listener so a long-open tab picks up a reseed or a colleague's change; removed on unmount.
  useEffect(() => {
    // Refetch server state and adopt it only when there's no unsaved local edit, per the dirty check below.
    const onFocus = () => {
      if (!activeTenant?.id) return
      api.get('/tenant-modules', { params: { tenant_id: activeTenant.id } })
        .then(res => {
          setRefreshError(false)
          const tier = LEGACY_TO_TIER[res.data?.package] ?? 'core'
          const ad   = Array.isArray(res.data?.addons) ? res.data.addons : []
          const legacy = !res.data?.package
          const { pkg: p, addons: a, savedAt: s } = stateRef.current
          const dirty = p !== s.pkg || !sameSet(a, s.addons)
          // Only adopt the fresh server truth when there is no pending local change.
          if (!dirty) { setPkg(tier); setAddons(ad) }
          setSavedAt({ pkg: tier, addons: ad }); setIsLegacy(legacy)
        })
        .catch(() => setRefreshError(true))
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [activeTenant?.id])
  const toggleAddon = (id: string) => setAddons(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])

  // Persist { package, addons }. The backend re-checks authorization + validates.
  const save = async () => {
    setSaving(true)
    try {
      await api.put('/tenant-modules', { tenant_id: activeTenant?.id, package: pkg, addons })
      setSavedAt({ pkg, addons })
      // Refresh the session and any open Integrations screen (INV-1211-6).
      await refreshUser?.()
      // The prefix key already covers the health key; both are listed so the intent stays explicit.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['integrations'] }),
        queryClient.invalidateQueries({ queryKey: ['integrations', 'health'] }),
      ])
      flashSavedOk()
    } catch { notifyError(t('statusList.saveFailed')) }
    setSaving(false)
  }

  // PKG-NO-TENANT-1 (Danny 03-12, live): without an active bureau (a super admin before the bureau pick) the load
  // effect never runs, so the screen used to show "fetching" forever; an honest notice instead of a fake wait.
  if (!activeTenant?.id) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 160 }}>
      <BodyText style={{ color: 'var(--text-muted)' }}>{t('modules.noTenant')}</BodyText>
    </div>
  )
  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 160 }}>
      <BodyText style={{ color: 'var(--text-muted)' }}>{t('modules.loading')}</BodyText>
    </div>
  )
  if (loadError) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 160 }}>
      <BodyText style={{ color: 'var(--color-danger-text)' }}>{t('statusList.loadError')}</BodyText>
    </div>
  )

  return (
    <div style={{ maxWidth: 720 }}>
      {refreshError && (
        <ErrorBanner variant="subtle" onDismiss={() => setRefreshError(false)} style={{ marginBottom: 12 }}>{t('modules.refreshError')}</ErrorBanner>
      )}
      {/* MODULES-SUBTABS-1 (Danny 24-08 "3 subtabjes aub"): grew to five tabs (users 25-08, tiers 30-08) — SubTabBar is the one shared switcher (roving tabindex, §6). */}
      <div style={{ marginBottom: 20 }}>
        <SubTabBar active={subTab} onChange={(id) => setSubTab(id as ModulesSubTab)} tabs={[
          { id: 'pricing', label: t('modules.tabs.pricing') },
          { id: 'tiers', label: t('modules.tabs.tiers') },
          { id: 'budgets', label: t('modules.tabs.budgets') },
          { id: 'package', label: t('modules.tabs.package') },
          { id: 'users', label: t('modules.tabs.users') },
        ]} />
      </div>

      {/* Platform pricing (CREDITS-1) — the AI markup % and the workflow credit
          price knobs; superadmin-only. */}
      {subTab === 'pricing' && <PlatformPricingCard />}

      {/* AI/workflow usage-tier catalogue + per-tenant tier assignment (TASK F wiring). */}
      {subTab === 'tiers' && <BillingTiersCard />}

      {/* CREDITS-2-FE deel 2 — package + per-tenant monthly budgets (Danny: "vul beiden en toon ze hier"). */}
      {subTab === 'budgets' && <BillingBudgetsCard />}

      {/* MODULES-USERS-SUBTAB-1 (K-167/K-175) — per-package included users + extra
          user price, plus the live per-tenant seat table. */}
      {subTab === 'users' && <BillingUsersCard />}

      {subTab === 'package' && (<>
      {/* Legacy package notice: when package is null, show a migration prompt */}
      {isLegacy && (
        <BodyText as="div" style={{ color: 'var(--text-muted)', marginBottom: 20, padding: '12px 14px',
          background: 'var(--color-info-bg)', borderRadius: 8, border: '1px solid var(--color-info)' }}>
          {t('modules.legacyPackage')}
        </BodyText>
      )}
      {/* Base package (one of three) */}
      <GroupLabel style={{ marginBottom: 10 }}>
        {t('modules.tierHeading')}
      </GroupLabel>
      {/* Shared SegmentedControl (audit finding, §4/§11) replaces the hand-rolled radio
          cards + hardcoded white check — same tier semantics/payload (setPkg(tier.id)),
          same success-green tint the "activate" flow already uses for "this is on". */}
      <div style={{ marginBottom: 28 }}>
        <SegmentedControl
          ariaLabel={t('modules.tierHeading')}
          color="var(--color-success)"
          // Only the chosen package is green, in exactly the add-on rows' green
          // (Danny 11-08). `color` drives the text + full border; activeFill is the
          // flat token those rows use, which no color-mix reproduces.
          activeOnly
          activeFill="var(--color-success-bg)"
          value={pkg}
          onChange={setPkg}
          options={PACKAGES.map(tier => ({
            value: tier.id,
            label: tier.name,
            description: t(`modules.tierDesc.${tier.id}`),
            icon: tier.Icon,
          }))}
        />
      </div>

      {/* Add-ons (toggle on top of the package) */}
      <GroupLabel style={{ marginBottom: 10 }}>
        {t('modules.addonsHeading')}
      </GroupLabel>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 28 }}>
        {ADDONS.map(addon => {
          // The active face follows the SAVED state; the toggle shows the pending choice.
          const on = addons.includes(addon.id)
          const savedOn = savedAt.addons.includes(addon.id)
          const unsaved = on !== savedOn
          const disabled = addon.comingSoon
          const AddonIcon = addon.Icon
          return (
            <div key={addon.id}
              onClick={disabled ? undefined : () => toggleAddon(addon.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px',
                borderRadius: 10, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.55 : 1,
                // ONE green for both lists (Danny 11-08, exact values): the
                // --color-success-bg fill with the full --color-success border. That
                // pastel is NOT a mix of the green — measured, the closest mix (14%)
                // is visibly off — so it can only come from the token itself, which
                // is why the package picker below reads the SAME two tokens instead
                // of a color-mix approximation.
                background: savedOn ? 'var(--color-success-bg)' : 'var(--surface)',
                border: `1px solid ${savedOn ? 'var(--color-success)' : 'var(--border)'}` }}>
              {addon.image
                ? <img src={addon.image} alt="" width={18} height={18} style={{ flexShrink: 0, objectFit: 'contain', borderRadius: 4 }} />
                : AddonIcon ? <AddonIcon size={16} color={savedOn ? 'var(--color-success)' : 'var(--text-muted)'} style={{ flexShrink: 0 }} /> : null}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>{t(`modules.addon.${addon.id}`)}</div>
                <PageSubtitle as="div" style={{ marginTop: 2 }}>{t(`modules.addonDesc.${addon.id}`)}</PageSubtitle>
              </div>
              {unsaved && <Caption>{t('modules.unsaved')}</Caption>}
              {/* Shared Toggle (audit finding, §4/§11) replaces the hand-rolled switch +
                  hardcoded white thumb — same on/off semantics (toggleAddon). Wrapped with
                  its own stopPropagation so clicking the switch directly does not ALSO fire
                  the row's own onClick (which would double-toggle it straight back off). */}
              <div onClick={(e) => e.stopPropagation()}>
                <Toggle checked={on} onChange={() => toggleAddon(addon.id)} disabled={disabled}
                  ariaLabel={t(`modules.addon.${addon.id}`)} />
              </div>
              {disabled && (
                <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--color-info)',
                  background: 'var(--color-info-bg)', borderRadius: 999, padding: '2px 8px' }}>
                  {t('modules.comingSoon')}
                </span>
              )}
            </div>
          )
        })}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 40 }}>
        <SaveButton onClick={save} disabled={saving || !hasChange} saved={savedOk}
          style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {savedOk ? <><Check size={13} /> {t('modules.savedActive')}</>
          : saving  ? <><Spinner size={13} /> {t('common.saving')}</>
          :           <><Save size={13} /> {t('modules.activate')}</>}
        </SaveButton>
      </div>
      </>)}
    </div>
  )
}
