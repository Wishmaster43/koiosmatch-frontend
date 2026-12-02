/**
 * AppsContext — which paid add-on "apps" are enabled for the current tenant.
 *
 * Drives two things in the UI:
 *   1. The Apps section in Settings (toggle on/off).
 *   2. Module visibility in the workflow builder (a module only shows if its
 *      required app is enabled — see MODULE_APP_MAP in modules/index.js).
 *
 * NOTE: this is UI gating only. The backend must reject calls to disabled apps;
 * a user can edit the cached list in localStorage.
 *
 * The connector catalogue itself (AppDef, AVAILABLE_APPS) lives in appsCatalog.tsx.
 */
import { createContext, useContext, useState, useEffect } from 'react'
import type { ReactNode } from 'react'
import api from '../lib/api'
import { useBureauScope } from './auth/useBureauScope'

interface AppsValue {
  enabled: string[]
  setApps: (newEnabled: string[]) => void
  isAppEnabled: (appId: string) => boolean
  loading: boolean
}

const AppsContext = createContext<AppsValue | null>(null)

export function AppsProvider({ children }: { children: ReactNode }) {
  // List of enabled app IDs. Seeded synchronously from the localStorage cache so
  // the UI doesn't flicker on load, then refreshed from the server below.
  const [enabled, setEnabled] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('enabled_apps') ?? '[]') as string[] } catch { return [] }
  })
  const [loading, setLoading] = useState(true)
  // The shared bureau gate (TENANT-GATE-FE-1): quiet before login and before the bureau pick,
  // a new scope key per login / pick / tenant switch.
  const { ready, scopeKey } = useBureauScope()

  // Fetch the authoritative enabled-apps list per bureau scope and update the cache.
  // Backend contract: GET /settings/apps returns { enabled: ["whatsapp", ...] }.
  useEffect(() => {
    if (!ready) { setLoading(false); return }
    // Alive guard: a late response from a previous session/tenant must not overwrite state or poison the shared localStorage cache (mirrors LookupsContext).
    let alive = true
    api.get('/settings/apps')
      .then(res => {
        if (!alive) return
        const list = res.data?.enabled ?? res.data ?? []
        const normalized = Array.isArray(list) ? list : []
        setEnabled(normalized)
        localStorage.setItem('enabled_apps', JSON.stringify(normalized))
      })
      .catch(() => {})
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [ready, scopeKey])

  // True if the given app ID is currently enabled (used to gate UI/modules).
  const isAppEnabled = (appId: string) => enabled.includes(appId)

  // Replace the enabled list (called by Settings after a successful PUT) and cache it.
  const setApps = (newEnabled: string[]) => {
    setEnabled(newEnabled)
    localStorage.setItem('enabled_apps', JSON.stringify(newEnabled))
  }

  const value: AppsValue = { enabled, setApps, isAppEnabled, loading }
  return <AppsContext.Provider value={value}>{children}</AppsContext.Provider>
}

// Convenience hook for components: useApps() instead of useContext(AppsContext).
export function useApps(): AppsValue | null {
  return useContext(AppsContext)
}
