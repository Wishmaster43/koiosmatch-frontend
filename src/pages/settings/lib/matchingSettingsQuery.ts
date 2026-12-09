/**
 * matchingSettingsQuery — shared react-query access to the tenant matching settings
 * (GET /settings/matching) and the flat settings map (GET /settings), so every settings
 * screen that reads them follows LIVE-DATA-1: one cache, a write invalidates its readers.
 */
import { useQuery } from '@tanstack/react-query'
import api, { unwrap } from '@/lib/api'
import { queryClient } from '@/lib/queryClient'

// Prefix shared with useMatchApprovalMode (own data shape), so a prefix invalidation reaches both.
export const MATCHING_SETTINGS_KEY = ['settings', 'matching'] as const
// The raw matching row as the settings screens read it (a sub-key, never the badge's exact key).
export const MATCHING_ROW_KEY = [...MATCHING_SETTINGS_KEY, 'row'] as const
// The flat GET /settings map (top-level tenant keys).
export const SETTINGS_FLAT_KEY = ['settings', 'flat'] as const

// The matching row; anything but a real object is an error so defaults never pass as saved values.
export function useMatchingSettingsRow() {
  return useQuery({
    queryKey: MATCHING_ROW_KEY,
    queryFn: async ({ signal }) => {
      const m = unwrap(await api.get('/settings/matching', { signal }))
      if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error('matching settings: not an object')
      return m as Record<string, unknown>
    },
    retry: false,
  }, queryClient)
}

// The flat tenant settings map; an empty body reads as {}.
export function useSettingsFlat() {
  return useQuery({
    queryKey: SETTINGS_FLAT_KEY,
    queryFn: async ({ signal }) => (unwrap(await api.get('/settings', { signal })) ?? {}) as Record<string, unknown>,
    retry: false,
  }, queryClient)
}

// Invalidate the PREFIX so the matches approval badge refetches along with the settings screens.
export function invalidateMatchingSettings() {
  void queryClient.invalidateQueries({ queryKey: MATCHING_SETTINGS_KEY })
}
