/**
 * MatchingTab — the vacancy's per-dimension importance for the AI matcher: an
 * optional TEMPLATE picker (MATCH-TEMPLATE-1) above one slider per dimension (1..5).
 * Picking a template SNAPSHOTS its weights onto this vacancy (a copy, never a live
 * link — later template edits do not update this vacancy); a manual slider edit
 * afterwards is a normal weight override, same UX as before templates existed.
 * Templates themselves are managed in Settings (out of scope here; read-only list).
 * The GLOBAL matcher strictness lives in Settings → Vacancies → Matching
 * (/settings/matching); this is only the per-vacancy weight set. Saves to
 * PATCH /vacancies/{id} { match_weights } or { match_weight_template_id } — either
 * way the response's resolved weights + provenance are the source of truth
 * (see useVacancyRecord.updateVacancy).
 */
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Save, Check, Info } from 'lucide-react'
import CreatableSelect from '@/components/ui/CreatableSelect'
import SaveableSectionHeader from '@/components/ui/SaveableSectionHeader'
import WeightSliderRow from '@/components/forms/WeightSliderRow'
// HUISSTIJL-1: title/group-label are the shared typography atoms.
import { SectionTitle, GroupLabel } from '@/components/ui/typography'
import { useMatchWeightTemplates } from '../hooks/useMatchWeightTemplates'
import { MATCH_DIMENSIONS as DIMENSIONS, buildMatchWeights as buildWeights } from '../data/matchWeights'
import type { VacancyDetail } from '@/types/vacancy'
import type { Id } from '@/types/common'
import { useTimedFlag } from '@/hooks/useTimedFlag'

// Match-weight sliders tab: local editable weights seeded from the vacancy, saved back through onUpdate.
export default function MatchingTab({ vacancy: v, onUpdate }: { vacancy: VacancyDetail; onUpdate?: (id: Id | undefined, patch: Record<string, unknown>) => void | Promise<boolean> }) {
  const { t } = useTranslation('vacancies')
  const { templates, loading: templatesLoading, error: templatesError } = useMatchWeightTemplates()

  // Local weights, resynced whenever the server's stored set changes (switching to
  // a different vacancy, or a fresh template-snapshot response) — the parent only
  // hands down a new object reference when the value actually changed.
  const [weights, setWeights] = useState<Record<string, number>>(() => buildWeights(v.matchWeights as Record<string, unknown>))
  // Resyncs local weights whenever the vacancy id or its stored weights actually change (a different vacancy, or a fresh server snapshot).
  useEffect(() => { setWeights(buildWeights(v.matchWeights as Record<string, unknown>)) }, [v.id, v.matchWeights])

  const [saved, flashSaved] = useTimedFlag(1500)
  const setW = (d: string, val: number) => setWeights(p => ({ ...p, [d]: val }))
  // Gate "Saved ✓" on the real PATCH result — a failing save (403/422/network) must not
  // read as success (Danny 22-07). onUpdate returning void (older callers) counts as success.
  const save = () => {
    Promise.resolve(onUpdate?.(v.id, { matchWeights: weights })).then(ok => {
      if (ok !== false) { flashSaved() }
    })
  }

  // Assigning a template previews its weights immediately (optimistic); the PATCH
  // response reconciles both the weights and the provenance via the effect above.
  const pickTemplate = (templateId: string) => {
    if (!templateId) return
    const tpl = templates.find(x => String(x.id) === templateId)
    if (tpl) setWeights(buildWeights(tpl.weights))
    onUpdate?.(v.id, { matchWeightTemplateId: templateId })
  }

  // Provenance label — only shown while the linked template still exists.
  const basedOnName = v.matchWeightTemplateId
    ? templates.find(x => String(x.id) === String(v.matchWeightTemplateId))?.name
    : undefined

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* HUISSTIJL-1: the shared SaveButton paints the §4 success pair while `saved`
          is true — a plain Button would grey it out via its disabled recipe. */}
      {/* DRY: the savedLabel/saveLabel JSX mirrors VacancyMatchingSettings' own header
          call — both are the "matching" feature's save action, same t() keys and
          icons; the shared markup already lives in SaveableSectionHeader, so this
          is the caller's own two-line label, not a third copy of the header itself. */}
      <SaveableSectionHeader
        title={<SectionTitle as="div">{t('matching.title')}</SectionTitle>} subtitle={t('matching.subtitle')}
        saved={saved} onSave={save} buttonStyle={{ flexShrink: 0 }}
        savedLabel={<><Check size={13} /> {t('matching.saved')}</>}
        saveLabel={<><Save size={13} /> {t('matching.save')}</>} />

      {/* Template picker (MATCH-TEMPLATE-1) — four explicit UI states: loading,
          error, empty (no templates configured yet) and the ready select. V18
          (VACATURES-100): searchable CreatableSelect (was a plain <select>). */}
      <div>
        <GroupLabel style={{ letterSpacing: '0.04em', marginBottom: 6 }}>
          {t('matching.profile')}
        </GroupLabel>
        {templatesLoading ? (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('common:loading')}</div>
        ) : templatesError ? (
          <div style={{ fontSize: 12, color: 'var(--color-danger-text)' }}>{t('matching.templatesError')}</div>
        ) : (
          <CreatableSelect value={v.matchWeightTemplateId ?? ''} onChange={pickTemplate} allowCreate={false}
            placeholder={t('matching.custom')}
            options={[{ value: '', label: t('matching.custom') }, ...templates.map(tpl => ({ value: String(tpl.id), label: tpl.name }))]} />
        )}
        {!templatesLoading && !templatesError && templates.length === 0 && (
          <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{t('matching.noTemplates')}</p>
        )}
        {/* Snapshot semantics — say once that this is a copy, never a live link. */}
        <p style={{ display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
          <Info size={12} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{basedOnName ? `${t('matching.basedOn', { name: basedOnName })} ` : ''}{t('matching.snapshotHint')}</span>
        </p>
      </div>

      {/* Canon (05-08): 12px weight readout here, matching the identical row-label
          convention on the Publiceren tab (mirrors the add-modal's own 11px — see
          WeightSliderRow's own doc comment for the shared 0-based/1..5 + no-% rationale). */}
      {DIMENSIONS.map(d => (
        <WeightSliderRow key={d} label={t(`matching.dim.${d}`)} weight={weights[d] ?? 3}
          onChange={w => setW(d, w)} weightFontSize={12}
          sliderLabels={[t('matching.less'), t('matching.balanced'), t('matching.very')]}
          ariaLabel={t(`matching.dim.${d}`)} />
      ))}
    </div>
  )
}
