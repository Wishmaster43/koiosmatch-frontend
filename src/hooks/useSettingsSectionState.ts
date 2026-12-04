import { useState } from 'react'
import { useTimedFlag } from './useTimedFlag'

// The five state flags every settings-section screen repeats around its own
// load-once-on-mount effect: the saved flash (useTimedFlag, TEARDOWN-TIMER-1) and
// saving feedback, loading/error state, and a
// reloadKey bump to retry the fetch. Callers still own their own useEffect and
// form fields — this only collects the boilerplate quintet (BrandSettings/
// CompanySettings DRY round P4).
export function useSettingsSectionState() {
  const [saved, flashSaved] = useTimedFlag(2000)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  return { saved, flashSaved, saving, setSaving, loading, setLoading, loadError, setLoadError, reloadKey, setReloadKey }
}
