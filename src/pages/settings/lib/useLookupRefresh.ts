import { useCallback } from 'react'
import { useLookupsOptional } from '@/context/LookupsContext'
import { invalidateCachedLookup } from '@/lib/useCachedLookup'

// Returns a refresh function for a settings lookup editor: after a successful write it reloads the
// LookupsContext and invalidates the cached-lookup consumers under the written url prefix (LIVE-DATA-1).
export function useLookupRefresh(urlPrefix: string): () => void {
  const lookups = useLookupsOptional()
  const reload = lookups?.reload
  return useCallback(() => {
    reload?.()
    invalidateCachedLookup(urlPrefix)
  }, [reload, urlPrefix])
}
