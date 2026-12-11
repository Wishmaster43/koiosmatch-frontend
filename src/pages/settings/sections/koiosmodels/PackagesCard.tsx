/**
 * PackagesCard — per package: which flavours a tenant on that package may pick,
 * plus the effort ceiling. Flavour membership is a 3-item toggle set via the
 * shared `ChipMultiSelect` (CHIP-TINT-1 selected-chip look, §11 — never a
 * hand-rolled copy of that chip). The max-effort ceiling IS a dropdown (open
 * vocabulary) via CreatableSelect.
 */
import { useTranslation } from 'react-i18next'
import { labelOrRaw } from '@/lib/labelOrRaw'
import CreatableSelect from '@/components/ui/CreatableSelect'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import SaveRow from '@/components/ui/SaveRow'
import { SectionTitle, Caption } from '@/components/ui/typography'
import { patchKoiosModelsAdmin } from './api'
import { FLAVOR_KEYS, EFFORT_LEVELS } from './types'
import { useCardDraft } from './useCardDraft'
import { cardStyle } from './cardStyles'
import type { FlavorKey, KoiosPackageEntry, KoiosModelsAdminData } from './types'

// Per-package flavour toggles + effort ceiling editor.
export default function PackagesCard({ data, onSaved }: { data: KoiosModelsAdminData; onSaved: (patch: Partial<KoiosModelsAdminData>) => void }) {
  const { t, i18n } = useTranslation('settings')
  const { draft, setDraft, saving, saved, error, dirty, save } = useCardDraft(
    data.packages,
    (draft) => patchKoiosModelsAdmin({ packages: draft }),
    (draft, original) => JSON.stringify(draft) !== JSON.stringify(original),
    (result) => onSaved({ packages: result.packages }),
  )

  const effortOptions = EFFORT_LEVELS.map(e => ({ value: e, label: t(`koiosModelsAdmin.effortLevel.${e}`) }))
  const packageKeys = Object.keys(data.packages)

  // Flips one flavour's membership in a package's allowed set, in local draft state.
  const toggleFlavor = (pkg: string, flavor: FlavorKey) => {
    setDraft(d => {
      const current = d[pkg].allowed_flavors
      const next = current.includes(flavor) ? current.filter(f => f !== flavor) : [...current, flavor]
      return { ...d, [pkg]: { ...d[pkg], allowed_flavors: next } }
    })
  }

  return (
    <div style={cardStyle}>
      <SectionTitle style={{ marginBottom: 4 }}>{t('koiosModelsAdmin.packages.title')}</SectionTitle>
      <Caption style={{ display: 'block', marginBottom: 12 }}>{t('koiosModelsAdmin.packages.subtitle')}</Caption>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {packageKeys.map(pkg => (
          <div key={pkg} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <SectionTitle as="span" style={{ width: 140, flexShrink: 0 }}>
              {labelOrRaw(t, i18n, 'billingBudgets.package.' + pkg, pkg, 'settings')}
            </SectionTitle>
            <ChipMultiSelect
              options={FLAVOR_KEYS.map(f => ({ value: f, label: t(`koiosModelsAdmin.flavorLabel.${f}`) }))}
              values={draft[pkg].allowed_flavors}
              onToggle={v => toggleFlavor(pkg, v as FlavorKey)}
              ariaLabel={t('koiosModelsAdmin.packages.title')}
              selectAll={false}
            />
            <Caption>{t('koiosModelsAdmin.packages.maxEffort')}</Caption>
            <CreatableSelect
              value={draft[pkg].max_effort}
              options={effortOptions}
              allowCreate={false}
              onChange={v => setDraft(d => ({ ...d, [pkg]: { ...d[pkg], max_effort: v as KoiosPackageEntry['max_effort'] } }))}
              menuWidth={140}
            />
          </div>
        ))}
      </div>

      <SaveRow error={error} saved={saved} saving={saving} dirty={dirty} onSave={save} label={t('koiosModelsAdmin.save')} />
    </div>
  )
}
