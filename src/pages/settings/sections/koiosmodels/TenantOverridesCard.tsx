/**
 * TenantOverridesCard — per-tenant flavour ceiling/floor. A searchable tenant
 * picker (CreatableSelect over useAuth().tenants — the same superadmin list the
 * TenantSwitcher already loads, no second fetch) selects which override to edit;
 * `min_flavor` is a FLOOR ("bump all requests for this tenant up") and
 * `allowed_flavors` a ceiling — both null/empty means no override at all.
 * Clearing sends null through PATCH rather than dropping the key, so the
 * override actually resets server-side (§3A VAC-CLEAR-1).
 */
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import CreatableSelect from '@/components/ui/CreatableSelect'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import SaveRow from '@/components/ui/SaveRow'
import { SectionTitle, Caption } from '@/components/ui/typography'
import { useNumberFormat } from '@/lib/formatters'
import { useAuth } from '@/context/AuthContext'
import { patchKoiosModelsAdmin } from './api'
import { FLAVOR_KEYS } from './types'
import { catalogEntryFor, costHintText } from './catalogLookup'
import { useCardDraft } from './useCardDraft'
import { cardStyle } from './cardStyles'
import type { FlavorKey, KoiosTenantOverride, KoiosModelsAdminData } from './types'

const NO_FLOOR = '' // maps to null — no floor set

const EMPTY_OVERRIDE: KoiosTenantOverride = { allowed_flavors: null, min_flavor: null }

// Card body: picks a tenant then edits its flavour floor/ceiling in a local draft, saved only on explicit Save.
export default function TenantOverridesCard({ data, onSaved }: { data: KoiosModelsAdminData; onSaved: (patch: Partial<KoiosModelsAdminData>) => void }) {
  const { formatCurrency } = useNumberFormat()
  const { t } = useTranslation('settings')
  const tenants = useAuth()?.tenants ?? []
  const [tenantId, setTenantId] = useState<string>('')
  const { draft, setDraft, saving, saved, error, dirty, save } = useCardDraft(
    data.tenants,
    (draft) => patchKoiosModelsAdmin({ tenants: draft }),
    (draft, original) => JSON.stringify(draft) !== JSON.stringify(original),
    (result) => onSaved({ tenants: result.tenants }),
  )

  const tenantOptions = tenants.map((tn: { id: string; name?: string }) => ({ value: tn.id, label: tn.name ?? tn.id }))
  const current = tenantId ? (draft[tenantId] ?? EMPTY_OVERRIDE) : null
  const floorOptions = [
    { value: NO_FLOOR, label: t('koiosModelsAdmin.tenantOverrides.noFloor') },
    ...FLAVOR_KEYS.map(f => ({ value: f, label: t(`koiosModelsAdmin.flavorLabel.${f}`) })),
  ]

  // Cost line of the chosen floor model, from the catalogue; null when no floor or no priced entry.
  const floorEntry = current?.min_flavor ? catalogEntryFor(data.catalog, data.flavors[current.min_flavor]) : undefined
  const floorPrice = costHintText(floorEntry, v => formatCurrency(v, 'EUR', 2, 2), t('koiosModelsAdmin.flavors.per1m'))

  // Merges a partial patch into the currently selected tenant's draft override.
  const updateCurrent = (patch: Partial<KoiosTenantOverride>) => {
    if (!tenantId) return
    setDraft(d => ({ ...d, [tenantId]: { ...(d[tenantId] ?? EMPTY_OVERRIDE), ...patch } }))
  }

  // Adds/removes one flavour from the current tenant's allowed ceiling; an empty result clears it entirely (null, not []).
  const toggleFlavor = (flavor: FlavorKey) => {
    if (!tenantId || !current) return
    const list = current.allowed_flavors ?? []
    const next = list.includes(flavor) ? list.filter(f => f !== flavor) : [...list, flavor]
    updateCurrent({ allowed_flavors: next.length ? next : null })
  }

  return (
    <div style={cardStyle}>
      <SectionTitle style={{ marginBottom: 4 }}>{t('koiosModelsAdmin.tenantOverrides.title')}</SectionTitle>
      <Caption style={{ display: 'block', marginBottom: 12 }}>{t('koiosModelsAdmin.tenantOverrides.subtitle')}</Caption>

      <CreatableSelect
        value={tenantId}
        options={tenantOptions}
        allowCreate={false}
        onChange={setTenantId}
        placeholder={t('koiosModelsAdmin.tenantOverrides.pickTenant')}
        menuWidth={280}
      />

      {current && (
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Caption style={{ width: 140, flexShrink: 0 }}>{t('koiosModelsAdmin.tenantOverrides.minFlavor')}</Caption>
            <CreatableSelect
              value={current.min_flavor ?? NO_FLOOR}
              options={floorOptions}
              allowCreate={false}
              onChange={v => updateCurrent({ min_flavor: v === NO_FLOOR ? null : (v as FlavorKey) })}
              menuWidth={160}
            />
          </div>
          <Caption>{t('koiosModelsAdmin.tenantOverrides.minFlavorHint')}</Caption>
          {floorEntry && floorPrice && (
            <Caption>{t('koiosModelsAdmin.tenantOverrides.floorCost', { model: floorEntry.label, price: floorPrice })}</Caption>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
            <Caption style={{ width: 140, flexShrink: 0 }}>{t('koiosModelsAdmin.tenantOverrides.allowedFlavors')}</Caption>
            <ChipMultiSelect
              options={FLAVOR_KEYS.map(f => ({ value: f, label: t(`koiosModelsAdmin.flavorLabel.${f}`) }))}
              values={current.allowed_flavors ?? []}
              onToggle={v => toggleFlavor(v as FlavorKey)}
              ariaLabel={t('koiosModelsAdmin.tenantOverrides.allowedFlavors')}
              selectAll={false}
            />
          </div>
          <Caption>{t('koiosModelsAdmin.tenantOverrides.allowedFlavorsHint')}</Caption>
        </div>
      )}

      <SaveRow error={error} saved={saved} saving={saving} dirty={dirty} onSave={save} label={t('koiosModelsAdmin.save')} />
    </div>
  )
}
