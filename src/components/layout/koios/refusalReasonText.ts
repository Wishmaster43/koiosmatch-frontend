/**
 * refusalReasonText — ONE translator for a Koios tool refusal's stable slug (KOIOS-DECLINE-ENVELOPE-LOCALE-1).
 * The BE answers a refusal with the slug in `reason` (REFUSAL-CONVENTION-1; declinedDuplicate() also stamps it as
 * `code`) and keeps `message` as its English fallback sentence. Both faces that render a refusal, the Koios
 * pending-action card and the notes assistant's AssistDeclinedFace, translate through this module, so a slug the
 * locale table knows (koios.pendingAction.reasons.*, guarded per locale by toolRefusalReasons.test.ts) reads in the
 * user's language on every surface, and an unknown slug falls back to the server text in exactly one place.
 */

// A refusal slug is snake_case ASCII; an English sentence (spaces, capitals, punctuation) never matches.
const SLUG = /^[a-z][a-z0-9_]*$/
export const isRefusalSlug = (value: unknown): value is string => typeof value === 'string' && SLUG.test(value)

// The common-namespace key a slug translates through.
export const refusalReasonKey = (slug: string) => `koios.pendingAction.reasons.${slug}`

// Translates a slug through t(); a missing key returns the fallback text (null when there is none); no slug returns the text.
export function translateRefusalReason(t: (key: string) => unknown, slug?: string | null, fallbackText?: string | null): string | null {
  if (!slug) return fallbackText ?? null
  const key = refusalReasonKey(slug)
  const translated = t(key)
  return translated === key || typeof translated !== 'string' ? (fallbackText ?? null) : translated
}
