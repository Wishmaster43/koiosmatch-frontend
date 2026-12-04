/**
 * Candidate write/read operations that aren't part of the list hook: creating a
 * candidate (POST /candidates), loading a full detail record (GET /candidates/{id})
 * and persisting drawer/header edits (PATCH). Kept out of the page/modal so those
 * stay presentational (§3). The detail GET soft-fails (→ null); the PATCH surfaces
 * notifyError on failure (ERR-1). createCandidate RETHROWS so the modal can still
 * map field-level 422 validation errors.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import api, { unwrap } from '@/lib/api'
import { notifyError } from '@/lib/notify'
import { extractApiError } from '@/lib/extractApiError'
import { invalidateCandidate } from '@/lib/invalidateEntity'
import { mapCandidate } from '../data/mapCandidate'
import { buildCandidatePatch } from '../data/candidatesShared'
import type { Candidate } from '@/types/candidate'
import type { Id } from '@/types/common'

// API body keys that feed the KPI donuts, so a PATCH touching them must refresh the stats.
const KPI_PATCH_KEYS = ['status', 'phase', 'owner_id', 'candidate_types', 'funnel_type', 'location_id']

// Create a candidate (POST /candidates) → mapped Candidate. Rethrows on failure so
// the caller can surface 422 field errors; tracks a `saving` flag for the button.
export function useCreateCandidate() {
  const [saving, setSaving] = useState(false)
  const createCandidate = async (body: Record<string, unknown>): Promise<Candidate> => {
    setSaving(true)
    try {
      const r = await api.post('/candidates', body)
      return mapCandidate(unwrap(r))
    } finally {
      setSaving(false)
    }
  }
  return { createCandidate, saving }
}

// Full-record load + edit persistence for the candidate drawer.
export function useCandidateRecord() {
  const { t } = useTranslation('candidates')
  const queryClient = useQueryClient()

  // GET the full detail record. 404 → 'gone' (a stale row: the record no longer exists,
  // e.g. after a reseed or another user's delete) so the page can drop the row + tell the
  // user; any other failure soft-fails to null (keep the light row, no data loss).
  const fetchDetail = async (id: Id): Promise<Candidate | 'gone' | null> => {
    try {
      const r = await api.get(`/candidates/${id}`)
      return mapCandidate(unwrap(r))
    } catch (e) {
      return (e as { response?: { status?: number } })?.response?.status === 404 ? 'gone' : null
    }
  }

  // Persist a UI patch (mapped to the API body). BUG CLASS FIX: this used to only
  // toast on failure, leaving every optimistic caller (list row + open drawer) stuck
  // showing a value the server rejected until the drawer was reopened. The caller
  // owns the list/selected/detail state (CandidatesPage/useCandidateDrawerActions),
  // so it — not this hook — knows what to put back; `revert` is an optional callback
  // the caller supplies to restore its own snapshot of the overwritten fields. Kept
  // optional so this stays a drop-in replacement for callers that don't pass one yet.
  // Returns a promise that resolves TRUE only when the write actually landed, so a
  // caller can act on success (the text pop-out closes its window on it). Existing
  // fire-and-forget callers simply ignore the return value. `onServerData` is an
  // optional callback (REFRESH-FIX-2) receiving the PATCH response body mapped
  // through mapCandidate, so a caller can adopt server-composed fields (e.g. a
  // full name assembled server-side) instead of trusting only its own optimistic merge.
  const patchCandidate = (
    id: Id,
    patch: Record<string, unknown>,
    revert?: () => void,
    onServerData?: (candidate: Candidate) => void,
  ): Promise<boolean> => {
    const body = buildCandidatePatch(patch)
    if (!Object.keys(body).length) return Promise.resolve(true)
    return api.patch(`/candidates/${id}`, body)
      .then(r => {
        // REFRESH-FIX-2: hand the server-mapped candidate back to the caller
        // before invalidating, so it can reconcile fields it composes server-side.
        onServerData?.(mapCandidate(unwrap(r)))
        // REFRESH-FIX-2: reconcile the applications cache — application rows
        // embed this candidate's joined name/function, which the caller's own
        // optimistic merge above never reaches.
        invalidateCandidate(queryClient)
        // LIVE-DATA-1: KPI dimensions refresh the stats; other fields skip them (STATS-OOM-1).
        if (KPI_PATCH_KEYS.some(k => k in body)) queryClient.invalidateQueries({ queryKey: ['candidates', 'stats'] })
        return true
      })
      .catch(err => {
        revert?.()
        notifyError(extractApiError(err, t('common:actionFailed')))
        return false
      })
  }

  return { fetchDetail, patchCandidate }
}
