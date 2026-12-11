/**
 * RoutingCard — per request-type flavour + effort routing. Chat is deliberately
 * absent from the four rows (note/generate/conversation/report-advice only) —
 * a Caption explains it follows the tenant's own flavour pick instead. The
 * effort picker collapses to "standard" and hides its options whenever the
 * routed flavour's model doesn't support an effort knob (available-model lookup).
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import CreatableSelect from '@/components/ui/CreatableSelect'
import SaveRow from '@/components/ui/SaveRow'
import { SectionTitle, Caption } from '@/components/ui/typography'
import { patchKoiosModelsAdmin } from './api'
import { REQUEST_TYPES, EFFORT_LEVELS } from './types'
import { modelSupportsEffort } from './catalogLookup'
import { useCardDraft } from './useCardDraft'
import { cardStyle } from './cardStyles'
import type { KoiosRequestType, KoiosModelsAdminData } from './types'

const NO_EFFORT_VALUE = '' // maps to null — "standaard" (tenant/platform default)

// Per-request-type flavour + effort routing card: a local draft against the tenant's saved routing, diffed for dirty state.
export default function RoutingCard({ data, onSaved }: { data: KoiosModelsAdminData; onSaved: (patch: Partial<KoiosModelsAdminData>) => void }) {
  const { t } = useTranslation('settings')
  const { draft, setDraft, saving, saved, error, dirty, save } = useCardDraft(
    data.routing,
    (draft) => patchKoiosModelsAdmin({ routing: draft }),
    (draft, original) => REQUEST_TYPES.some(rt => JSON.stringify(draft[rt]) !== JSON.stringify(original[rt])),
    (result) => onSaved({ routing: result.routing }),
  )

  // Memoised: option list only changes with the tenant's flavor catalog or the active locale.
  const flavorOptions = useMemo(() => (Object.keys(data.flavors) as Array<keyof typeof data.flavors>).map(f => ({
    value: f, label: t(`koiosModelsAdmin.flavorLabel.${f}`),
  })), [data, t])
  // Memoised like flavorOptions above — a fresh identity per render defeats the select's memo.
  const effortOptions = useMemo(() => [
    { value: NO_EFFORT_VALUE, label: t('koiosModelsAdmin.routing.effortDefault') },
    ...EFFORT_LEVELS.map(e => ({ value: e, label: t(`koiosModelsAdmin.effortLevel.${e}`) })),
  ], [t])

  return (
    <div style={cardStyle}>
      <SectionTitle style={{ marginBottom: 4 }}>{t('koiosModelsAdmin.routing.title')}</SectionTitle>
      <Caption style={{ display: 'block', marginBottom: 4 }}>{t('koiosModelsAdmin.routing.subtitle')}</Caption>
      <Caption style={{ display: 'block', marginBottom: 12 }}>{t('koiosModelsAdmin.routing.chatNote')}</Caption>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {REQUEST_TYPES.map((rt: KoiosRequestType) => {
          const entry = draft[rt]
          const modelId = data.flavors[entry.flavor]
          const supportsEffort = modelSupportsEffort(data.available, modelId) !== false
          return (
            <div key={rt} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <SectionTitle as="span" style={{ width: 150, flexShrink: 0 }}>
                {t(`koiosModelsAdmin.requestType.${rt}`)}
              </SectionTitle>
              <CreatableSelect
                value={entry.flavor}
                options={flavorOptions}
                allowCreate={false}
                onChange={v => setDraft(d => {
                  // Switching to a model without effort support must also DROP
                  // the stale effort — hiding the picker alone still PATCHed
                  // the old value (Opus round).
                  const nextFlavor = v as typeof entry.flavor
                  const nextSupports = modelSupportsEffort(data.available, data.flavors[nextFlavor]) !== false
                  return { ...d, [rt]: { ...d[rt], flavor: nextFlavor, effort: nextSupports ? d[rt].effort : null } }
                })}
                menuWidth={160}
              />
              {supportsEffort ? (
                <CreatableSelect
                  value={entry.effort ?? NO_EFFORT_VALUE}
                  options={effortOptions}
                  allowCreate={false}
                  onChange={v => setDraft(d => ({ ...d, [rt]: { ...d[rt], effort: v === NO_EFFORT_VALUE ? null : (v as NonNullable<typeof entry.effort>) } }))}
                  menuWidth={160}
                />
              ) : (
                <Caption>{t('koiosModelsAdmin.flavors.noEffort')}</Caption>
              )}
            </div>
          )
        })}
      </div>

      {/* DRY: identical SaveRow call to the sibling PackagesCard — SaveRow is already
          the shared save-row atom; the two cards' own bodies above differ. */}
      <SaveRow error={error} saved={saved} saving={saving} dirty={dirty} onSave={save} label={t('koiosModelsAdmin.save')} />
    </div>
  )
}
