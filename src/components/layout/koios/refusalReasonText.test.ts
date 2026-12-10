/**
 * refusalReasonText — the shared slug translator's own behaviour test (§16 SHARED-UNIT-TEST-1): slug detection,
 * a translated hit, the fallback order on a miss, and the no-slug case, with t() stubbed per case so the asserted
 * strings are keys and stub sentences, never a Dutch literal (§5).
 */
import { describe, it, expect } from 'vitest'
import { isRefusalSlug, refusalReasonKey, translateRefusalReason, refusalDetailText, REFUSAL_DETAIL_SLUGS } from './refusalReasonText'

// A t() that knows exactly one key and echoes every other key, like i18next does for a missing key.
const tKnowing = (known: string, sentence: string) => (key: string) => (key === known ? sentence : key)

describe('refusalReasonText', () => {
  it('recognises a snake_case slug and rejects sentences, empty strings and non-strings', () => {
    expect(isRefusalSlug('customer_blocked')).toBe(true)
    expect(isRefusalSlug('duplicate_candidate_archived')).toBe(true)
    expect(isRefusalSlug('Customer is blocked.')).toBe(false)
    expect(isRefusalSlug('klant geblokkeerd')).toBe(false)
    expect(isRefusalSlug('')).toBe(false)
    expect(isRefusalSlug('_leading')).toBe(false)
    expect(isRefusalSlug(null)).toBe(false)
    expect(isRefusalSlug(42)).toBe(false)
  })

  it('builds the common-namespace key for a slug', () => {
    expect(refusalReasonKey('task_not_found')).toBe('koios.pendingAction.reasons.task_not_found')
  })

  it('returns the translated sentence when the locale table knows the slug', () => {
    const t = tKnowing('koios.pendingAction.reasons.customer_blocked', 'translated sentence')
    expect(translateRefusalReason(t, 'customer_blocked', 'Server text')).toBe('translated sentence')
  })

  it('falls back to the server text, then to null, when the key is missing', () => {
    const t = tKnowing('koios.pendingAction.reasons.customer_blocked', 'translated sentence')
    expect(translateRefusalReason(t, 'not_a_known_slug', 'Server text')).toBe('Server text')
    expect(translateRefusalReason(t, 'not_a_known_slug')).toBeNull()
    expect(translateRefusalReason(t, 'not_a_known_slug', null)).toBeNull()
  })

  it('returns the server text (or null) when there is no slug at all', () => {
    const t = tKnowing('x', 'y')
    expect(translateRefusalReason(t, undefined, 'Server text')).toBe('Server text')
    expect(translateRefusalReason(t, null)).toBeNull()
  })

  it('treats a non-string t() result as a miss', () => {
    expect(translateRefusalReason(() => null, 'customer_blocked', 'Server text')).toBe('Server text')
  })

  // The detail line exists only for the five field-carrying slugs, and only when the server text is a real sentence.
  it('returns the server sentence as detail for a detail slug and null otherwise', () => {
    expect(REFUSAL_DETAIL_SLUGS).toHaveLength(5)
    for (const slug of REFUSAL_DETAIL_SLUGS) expect(refusalDetailText(slug, 'The field title is required.')).toBe('The field title is required.')
    expect(refusalDetailText('customer_blocked', 'Customer is blocked.')).toBeNull()
    expect(refusalDetailText('validation_failed', 'validation_failed')).toBeNull()
    expect(refusalDetailText('validation_failed')).toBeNull()
    expect(refusalDetailText(null, 'The field title is required.')).toBeNull()
  })
})
