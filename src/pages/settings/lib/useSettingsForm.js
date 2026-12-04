/**
 * useSettingsForm — removes the load/save/dirty boilerplate that every settings
 * section used to copy by hand (loadSettings on mount, a `value` state, a save()
 * that POSTs, and saved/saving flags).
 *
 * Pass a `defaults` map of { key: typedDefault }. Values coming back from the API
 * are strings, so we coerce each one to the type of its default (number/boolean/
 * string). The hook tracks dirtiness by comparing the live values to the last
 * persisted snapshot, so the scaffold's save button can disable itself until
 * there is actually something to save.
 *
 *   const form = useSettingsForm({ top_cities_n: 10, show_avatars: true })
 *   form.values.top_cities_n      // current value
 *   form.set('top_cities_n', 20)  // update one key
 *   form.dirty / loading / saving / saved
 *   form.save()                   // persists + resets the dirty baseline
 */
import { useEffect, useMemo, useState } from 'react'
import { useTimedFlag } from '@/hooks/useTimedFlag'
import { useTranslation } from 'react-i18next'
import { loadSettings, saveSettings } from './settingsApi'
import { notifyError } from '@/lib/notify'
import { extractApiError } from '@/lib/extractApiError'
import { getBoolSetting } from '@/lib/settings/useAllSettings'

// Coerce a stored (string) API value to the type of its default so the form
// state stays typed (number/boolean/string) regardless of what the server sent.
function coerce(raw, sample) {
  // BLANK-RESETS-1: a blank stored value means "not set" — the default, never 0.
  if (raw === '' || raw == null)   return sample
  if (typeof sample === 'number')  return Number(raw)
  if (typeof sample === 'boolean') return getBoolSetting({ v: raw }, 'v', sample)
  return raw == null ? '' : String(raw)
}

export function useSettingsForm(defaults) {
  const { t } = useTranslation('common')
  // Snapshot the defaults once (lazy init) so callers can pass an inline object
  // literal without retriggering the load effect on every render.
  const [base] = useState(() => defaults)
  const [values,  setValues]  = useState(base)
  const [initial, setInitial] = useState(base)
  const [loading, setLoading] = useState(true)
  const [saving,  setSaving]  = useState(false)
  // The 2 s "saved" flash; the shared hook clears its timer on unmount (CI red b7fe1367a, 03-12).
  const [saved,   flashSaved] = useTimedFlag(2000)
  // Per-field server validation messages from a 422 ({ key: firstMessage }).
  const [fieldErrors, setFieldErrors] = useState({})
  // A failed initial load must never be swallowed — otherwise `values` still holds
  // the hardcoded `defaults` and a consumer would render/save them as if they were
  // the real tenant policy (AVG-sensitive settings like retention windows). Consumers
  // show an error notice and Save stays blocked until a reload succeeds.
  const [loadError, setLoadError] = useState(false)

  // Load the persisted values once on mount, coercing each onto its default's
  // type; an alive-guard drops the result if the hook unmounted meanwhile.
  useEffect(() => {
    let alive = true
    loadSettings()
      .then(stored => {
        if (!alive) return
        const next = { ...base }
        for (const key of Object.keys(base)) {
          if (stored[key] !== undefined) next[key] = coerce(stored[key], base[key])
        }
        // A slow load must never clobber what the user ALREADY typed while it was
        // in flight (measured: the typed value vanished and Save went dark under
        // load) — keys the user touched (differ from the pre-load base) win; the
        // loaded snapshot stays the dirty baseline, so those edits count as dirty.
        setValues(prev => {
          const merged = { ...next }
          for (const key of Object.keys(base)) {
            if (prev[key] !== base[key]) merged[key] = prev[key]
          }
          return merged
        })
        setInitial(next)
      })
      .catch(() => { if (alive) setLoadError(true) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [base])

  // Update one key; editing a key also clears its server-side field error.
  const set = (key, val) => {
    setValues(prev => ({ ...prev, [key]: val }))
    setFieldErrors(prev => {
      if (!(key in prev)) return prev
      const rest = { ...prev }
      delete rest[key]
      return rest
    })
  }

  // The scaffold's save button is only enabled once the live values actually
  // differ from the last-persisted snapshot.
  const dirty = useMemo(
    () => JSON.stringify(values) !== JSON.stringify(initial),
    [values, initial],
  )

  // Optional `keys` limits the POST to a subset (a masked secret must never be
  // written back as dots — SchemaSection passes only the keys it may persist).
  const save = async (keys) => {
    // Never persist over an unknown policy — a failed load means `values` is still
    // the hardcoded defaults, not what the tenant actually has configured.
    if (loadError) return
    setSaving(true)
    try {
      const payload = Array.isArray(keys)
        ? Object.fromEntries(keys.filter(key => key in values).map(key => [key, values[key]]))
        : values
      await saveSettings(payload)
      // A cleared (null) value was dropped server-side, so the catalogue default applies:
      // show that default and make it the dirty baseline (only for keys in the payload).
      const persisted = { ...values }
      for (const key of Object.keys(payload)) {
        if (persisted[key] == null) persisted[key] = base[key]
      }
      setValues(persisted)
      setInitial(persisted)
      setFieldErrors({})
      flashSaved()
    } catch (err) {
      // Tie a 422 to its fields so the section can render the message under the input.
      const errors = err?.response?.status === 422 ? err.response.data?.errors : null
      if (errors && typeof errors === 'object') {
        setFieldErrors(Object.fromEntries(
          Object.entries(errors).map(([k, m]) => [k, Array.isArray(m) ? m[0] : String(m)]),
        ))
      }
      notifyError(extractApiError(err, t('actionFailed')))
    }
    finally { setSaving(false) }
  }

  return { values, set, setValues, initial, dirty, loading, saving, saved, save, loadError, fieldErrors }
}
