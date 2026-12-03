/**
 * useHelloflexClaimRelease (HF-CLAIM-RELEASE-1, batch X, decision Q12 of 23-11): drops an OPEN HelloFlex
 * claim (a create whose answer was lost, so every ensure keeps refusing the record as unconfirmed) after
 * a person confirmed in HelloFlex that nothing exists there. POST {claimReleaseUrl} {confirm: true}
 * (BE HelloFlexClaimReleaseRequest.php:23: true only) with a per-click Idempotency-Key: the BE executes
 * a repeat WITHOUT a key (answering 409 helloflex_claim_absent), so the key is what makes a double click
 * safe. 200 {released: true} toasts releaseClaimDone and refetches the links; a 409 (helloflex_claim_absent,
 * helloflex_claim_not_releasable, helloflex_ensure_in_flight; HelloFlexClaimReleaseController.php:44-46) and
 * a 422 are quiet statuses whose code renders the FE's own seven-locale sentence through notifyApiError,
 * never the server prose (BE lang rows exist in nl/en/it/pt only).
 */
import { useState } from 'react'
import api from '@/lib/api'
import { notifySuccess } from '@/lib/notify'
import { notifyApiError } from '@/lib/extractApiError'
import { withIdempotencyKey } from '@/lib/idempotency'
import type { operations } from '@/types/api-generated'

// Request body typed from the OpenAPI spec (§10 type-gen adoption); both release routes share the shape.
export type ClaimReleaseBody = operations['postCandidatesCandidateHelloflexClaimRelease']['requestBody']['content']['application/json']

type Translate = Parameters<typeof notifyApiError>[1]

// Returns the in-flight flag and the release action; `url` undefined means the entity has no release route (no-op).
export function useHelloflexClaimRelease(url: string | undefined, t: Translate, onReleased: () => void | Promise<void>) {
  const [releasing, setReleasing] = useState(false)

  // Fires the confirmed release once; the caller's refetch runs after the 200 so the card shows the real state.
  const release = async () => {
    if (!url || releasing) return
    setReleasing(true)
    try {
      const body: ClaimReleaseBody = { confirm: true }
      await api.post(url, body, withIdempotencyKey({ quietStatuses: [409, 422] }))
      notifySuccess(t('backofficeLinks.helloflex.releaseClaimDone'))
      await onReleased()
    } catch (err) {
      notifyApiError(err, t, t('backofficeLinks.helloflex.releaseClaimFailed'))
    } finally {
      setReleasing(false)
    }
  }

  return { releasing, release }
}
