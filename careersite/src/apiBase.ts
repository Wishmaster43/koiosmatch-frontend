/**
 * apiBase: the ONE resolution of the public career API base: the configured VITE_CAREER_API_URL or the
 * local Herd dev host. Side-effect free and without import.meta, so careersite/vite.config.ts can call it
 * at build time for the CSP (buildCareerCsp, CAREERSITE-CSP-META-1) and api.ts at runtime for every fetch:
 * one source, so the policy can never allow a different origin than the client calls.
 */
export const DEFAULT_CAREER_API_BASE = 'http://koiosmatch-api.test/api'

// A configured value wins verbatim (absolute or relative); only an unset value falls back to the dev default.
export function resolveCareerApiBase(configured: string | undefined): string {
  return configured ?? DEFAULT_CAREER_API_BASE
}
