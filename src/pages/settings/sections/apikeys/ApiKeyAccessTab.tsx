/**
 * ApiKeyAccessTab — the "Access" tab. Edits are local (draft) until "Save", which
 * persists the whole scope map. The row rendering lives in the shared ScopeEditor
 * so create + edit stay identical.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import ScopeEditor from './ScopeEditor'
import type { ScopeMap } from './ScopeEditor'
import { useScopeEntityLevels } from './useScopeEntityLevels'
import SaveButton from '@/components/ui/SaveButton'
import { PageSubtitle } from '@/components/ui/typography'
import { useTimedFlag } from '@/hooks/useTimedFlag'

interface ApiKeyAccessTabProps {
  scopes?: ScopeMap
  onSave: (draft: ScopeMap) => Promise<unknown>
}
// The Access tab: edits the scope map as a local draft, persisted only on Save.
export default function ApiKeyAccessTab({ scopes, onSave }: ApiKeyAccessTabProps) {
  const { t } = useTranslation('settings')
  const levelsByEntity = useScopeEntityLevels()
  const [draft, setDraft]   = useState(() => ({ ...(scopes ?? {}) }))
  const [saving, setSaving] = useState(false)
  const [saved, flashSaved] = useTimedFlag(1800)

  // Dirty when the draft scope map differs from the persisted one.
  const dirty = JSON.stringify(draft) !== JSON.stringify(scopes ?? {})

  // Persist the whole draft scope map, briefly showing a saved confirmation.
  const save = async () => {
    setSaving(true)
    try {
      await onSave(draft)
      flashSaved()
    } catch { /* surfaced by the detail container */ }
    setSaving(false)
  }

  return (
    <div style={{ maxWidth: 680 }}>
      {/* Save bar */}
      <div className="flex items-center justify-between" style={{ marginBottom: 14 }}>
        <PageSubtitle as="p">{t('apiKeys.access.subtitle')}</PageSubtitle>
        <SaveButton onClick={save} disabled={!dirty || saving} saved={saved} saving={saving} />
      </div>

      <ScopeEditor value={draft} onChange={setDraft} levelsByEntity={levelsByEntity} />
    </div>
  )
}
