/**
 * csp: builds the production Content-Security-Policy strings injected into
 * index.html at build time: buildCsp for the admin app (vite.config.js) and
 * buildCareerCsp for the public career site (careersite/vite.config.ts), both
 * written by the shared cspPlugin.ts. Pure functions of the resolved
 * VITE_* env, so they are unit-testable without spinning up Vite. Dev never gets
 * this meta tag: Vite's HMR client needs an inline websocket/eval-ish runtime
 * that a strict CSP would break; the Vite dev server itself serves no data,
 * it only proxies /api and /sanctum to the local backend (vite.config.js).
 */

import { resolveMapTiles, type MapTileEnv } from './mapTiles.ts'

// Env shape this builder reads — a subset of import.meta.env, passed in so the
// function stays pure and testable outside the Vite build pipeline.
interface CspEnv extends MapTileEnv {
  VITE_API_URL?: string
  VITE_WORKFLOW_API_URL?: string
  VITE_CSRF_URL?: string
}

// Extracts the origin (scheme+host+port) from an absolute URL; a relative
// value (the dev proxy shape, e.g. "/api") carries no separate origin and is
// skipped — it already resolves against 'self'.
function originOf(raw: string | undefined): string | null {
  if (!raw) return null
  try {
    const url = new URL(raw)
    return url.origin
  } catch {
    return null
  }
}

/**
 * Builds the CSP directive string from the resolved env. Collects the API,
 * workflow-engine and CSRF origins (when absolute) alongside every fixed host
 * this app is known to call: Stadia tiles (RadiusMap.tsx) and Facebook's SDK
 * script/graph/frame hosts (facebookSdk.ts, useEmbeddedSignup.ts). Fonts are
 * self-hosted (ONIX M-003), so no font host is allowed. Stadia geocoding goes
 * through the backend proxy (GEO-GEOCODE-SEARCH-1), so it never reaches the
 * browser.
 */
export function buildCsp(env: CspEnv): string {
  // De-duplicate extra connect-src origins gathered from env + fixed hosts.
  const connectOrigins = Array.from(
    new Set(
      [originOf(env.VITE_API_URL), originOf(env.VITE_WORKFLOW_API_URL), originOf(env.VITE_CSRF_URL)].filter(
        (o): o is string => o !== null,
      ),
    ),
  )
  // graph.facebook.com is allowed for Meta's own SDK internals (its script,
  // loaded below, calls its own graph host during Embedded Signup); no
  // first-party fetch to it is measured in src/ today (useEmbeddedSignup.ts
  // exchanges the login code against our own backend, not this host directly).
  // blob: is required for pdf.js's own fetch of the in-memory PDF blob URL
  // (DocPreviewModal.tsx:145/206 builds `blobUrl`, PdfPreview.tsx:68 passes it
  // to pdfjsLib.getDocument({ url }) — pdf.js issues a fetch against it, which
  // connect-src governs; Chrome does not match blob: against 'self').
  const connectSrc = [
    "'self'",
    'https://graph.facebook.com',
    'blob:',
    ...connectOrigins,
  ].join(' ')
  // img-src includes the API origin(s) too (uploaded avatars/logos/documents),
  // plus the configured tile provider origin (mapTiles.ts; OSM only as fallback).
  const imgSrc = ["'self'", 'data:', 'blob:', resolveMapTiles(env).origin, ...connectOrigins].filter(Boolean).join(' ')

  const directives = [
    "default-src 'self'",
    // Facebook's JS SDK (facebookSdk.ts, §7-documented exception) is injected
    // for WhatsApp Business Embedded Signup — without this host the script
    // load fails and the onboarding flow breaks (useEmbeddedSignup.ts).
    "script-src 'self' https://connect.facebook.net",
    // Vite/React inject inline <style> tags at runtime (CSS-in-JS-free but styled
    // components still set style attributes) — 'unsafe-inline' is required here.
    "style-src 'self' 'unsafe-inline'",
    `img-src ${imgSrc}`,
    "font-src 'self'",
    `connect-src ${connectSrc}`,
    // Facebook's SDK opens hidden xd_arbiter/staticxx iframes for its login flow.
    // This deliberately narrows what default-src 'self' used to allow for frames:
    // grep -rn '<iframe' src turned up no in-app <iframe> today (PdfPreview /
    // DocPreviewModal intentionally use <canvas>, AUDIT-3), so nothing measured
    // breaks. The next same-origin or blob: iframe (a document viewer, an email
    // preview) needs its own entry added here.
    "frame-src https://staticxx.facebook.com https://www.facebook.com",
    "object-src 'none'",
    "base-uri 'self'",
    // ONIX M-002: belt-and-braces under the sanitiser — should a <form> ever reach the
    // DOM, it cannot submit credentials to another origin. The SPA posts nothing as a
    // native form (grep '<form' → 7 onSubmit handlers, 0 `action=` attributes, 05-10).
    "form-action 'self'",
    // frame-ancestors cannot be set via a <meta http-equiv> CSP tag (the spec
    // ignores it there) — clickjacking protection for this app is a webserver/CDN
    // RESPONSE header on the app, portal and career-site hosts (frame-ancestors 'none',
    // X-Frame-Options DENY, HSTS, nosniff, Referrer-Policy): the infra row in
    // koiosmatch-api/docs/SERVERS.md §9 (ONIX L-002 follow-up, 01-10), never this file.
  ]
  return directives.join('; ')
}

// Input of the career site's policy: the ONE API base careersite/src/apiBase.ts resolves (the configured
// VITE_CAREER_API_URL or the local dev default), so the policy allows exactly the origin api.ts fetches.
export interface CareerCspInput {
  apiBase: string
}

/**
 * Builds the public career site's policy (CAREERSITE-CSP-META-1). Measured on careersite/src (04-12-2026):
 * the app fetches ONE origin (api.ts, credentials omitted), shows the bureau logo from a signed URL on that
 * same API origin (CareerSiteController logo_url), previews the applicant's photo through a blob: URL
 * (PhotoField.tsx createObjectURL), sets the brand colour through the CSSOM (theme.tsx setProperty, which
 * style-src does not govern), renders no iframe, no map, no third-party script and no web font; its
 * JSON-LD block is a non-executable data script that script-src does not govern. 'unsafe-inline' stays on
 * style-src only: the sanitised vacancy description (SafeHtml.tsx, DOMPurify keeps the style attribute)
 * may carry a bureau editor's inline styles. data: covers an asset Vite inlines below its size limit. A
 * map or an embed added later names its host here, never a wildcard.
 */
export function buildCareerCsp(input: CareerCspInput): string {
  const api = originOf(input.apiBase)
  // The API origin joins a directive only when the base is absolute; a relative base already resolves against 'self'.
  const withApi = (sources: string[]): string => (api ? [...sources, api] : sources).join(' ')
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src ${withApi(["'self'", 'data:', 'blob:'])}`,
    "font-src 'self'",
    `connect-src ${withApi(["'self'"])}`,
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
}
