import { describe, it, expect } from 'vitest'
import { buildCsp, buildCareerCsp } from './csp'

// Verifies the exact policy string for the production shape (absolute API URL,
// no separate workflow engine yet) matches what index.html should ship.
describe('buildCsp', () => {
  it('builds the full policy with self plus the measured hosts', () => {
    const policy = buildCsp({ VITE_API_URL: 'https://api.koiosmatch.nl/api' })
    // ONIX M-003: no Google font host may appear in the policy.
    expect(policy).not.toMatch(/googleapis|gstatic/)
    expect(policy).toBe(
      [
        "default-src 'self'",
        "script-src 'self' https://connect.facebook.net",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https://tiles-eu.stadiamaps.com https://api.koiosmatch.nl",
        "font-src 'self'",
        "connect-src 'self' https://graph.facebook.com blob: https://api.koiosmatch.nl",
        "frame-src https://staticxx.facebook.com https://www.facebook.com",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; '),
    )
  })

  // Regression for the CSP-1 REJECT: pdf.js fetches the blob: URL DocPreviewModal
  // builds for a PDF preview (PdfPreview.tsx:68 getDocument({ url: blobUrl })) —
  // without blob: in connect-src, Chrome blocks that fetch and every in-app PDF
  // preview (CV, documents, propose-flow) silently falls through to
  // documents.previewUnavailable.
  it('includes blob: in connect-src for the pdf.js DocPreviewModal fetch', () => {
    const policy = buildCsp({ VITE_API_URL: 'https://api.koiosmatch.nl/api' })
    expect(policy).toContain("connect-src 'self' https://graph.facebook.com blob:")
  })

  it('adds the workflow-engine origin when it differs from the API origin', () => {
    const policy = buildCsp({
      VITE_API_URL: 'https://api.koiosmatch.nl/api',
      VITE_WORKFLOW_API_URL: 'https://workflow.koiosmatch.nl/api',
    })
    expect(policy).toContain('https://api.koiosmatch.nl https://workflow.koiosmatch.nl')
  })

  it('skips a relative VITE_API_URL (dev proxy shape) — it already resolves against self', () => {
    const policy = buildCsp({ VITE_API_URL: '/api' })
    expect(policy).toBe(
      [
        "default-src 'self'",
        "script-src 'self' https://connect.facebook.net",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https://tiles-eu.stadiamaps.com",
        "font-src 'self'",
        "connect-src 'self' https://graph.facebook.com blob:",
        "frame-src https://staticxx.facebook.com https://www.facebook.com",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; '),
    )
  })

  it('de-duplicates origins shared by API and CSRF URLs', () => {
    const policy = buildCsp({
      VITE_API_URL: 'https://api.koiosmatch.nl/api',
      VITE_CSRF_URL: 'https://api.koiosmatch.nl/sanctum/csrf-cookie',
    })
    expect(policy).toContain(
      "connect-src 'self' https://graph.facebook.com blob: https://api.koiosmatch.nl",
    )
    expect(policy.match(/api\.koiosmatch\.nl/g)?.length).toBe(2) // once in connect-src, once in img-src
  })
})

describe('buildCsp map tiles (M-004)', () => {
  it('puts the configured tile origin in img-src and drops the default Stadia Maps host', () => {
    const policy = buildCsp({ VITE_MAP_TILE_URL: 'https://{s}.tiles.example.eu/{z}/{x}/{y}.png' })
    expect(policy).toContain('https://*.tiles.example.eu')
    expect(policy).not.toContain('stadiamaps.com')
  })
})

// CAREERSITE-CSP-META-1: the public career site's policy, built on the ONE API base its client resolves
// (careersite/src/apiBase.ts); the default below is that helper's dev value, pinned by apiBase.test.ts.
describe('buildCareerCsp (career site)', () => {
  it('allows exactly self plus the API origin, and none of the admin-only hosts', () => {
    const policy = buildCareerCsp({ apiBase: 'https://api.koiosmatch.nl/api' })
    expect(policy).toBe(
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https://api.koiosmatch.nl",
        "font-src 'self'",
        "connect-src 'self' https://api.koiosmatch.nl",
        "frame-src 'none'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; '),
    )
    expect(policy).not.toMatch(/facebook|openstreetmap|stadiamaps|googleapis|gstatic|unsafe-eval/)
  })

  it('names the local dev host when the client falls back to its default base', () => {
    const policy = buildCareerCsp({ apiBase: 'http://koiosmatch-api.test/api' })
    expect(policy).toContain("connect-src 'self' http://koiosmatch-api.test;")
    expect(policy).toContain("img-src 'self' data: blob: http://koiosmatch-api.test;")
  })

  it('adds no origin for a relative API base (a same-origin deployment resolves against self)', () => {
    const policy = buildCareerCsp({ apiBase: '/api' })
    expect(policy).toContain("img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-src 'none'")
  })
})
