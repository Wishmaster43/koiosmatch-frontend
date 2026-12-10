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

// Slugs whose server sentence names the specific field or value the slug alone cannot (CMBE, 10-12): the faces show
// that sentence as a detail line under the translated title instead of hiding it.
export const REFUSAL_DETAIL_SLUGS: readonly string[] = ['validation_failed', 'unknown_lookup_value', 'archive_blocked', 'action_rule_blocked', 'workflow_run_failed']

// The detail line for a refusal: the server sentence, only for a detail slug and only when it is a sentence, not an echoed slug.
export function refusalDetailText(slug?: string | null, serverText?: string | null): string | null {
  if (!slug || !REFUSAL_DETAIL_SLUGS.includes(slug)) return null
  if (!serverText || isRefusalSlug(serverText)) return null
  return serverText
}
