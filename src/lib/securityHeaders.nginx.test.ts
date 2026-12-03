/**
 * DOCKER-FE-1: the nginx snippet the two front-end images send (docker/nginx/security-headers.conf) carries exactly
 * STATIC_HOST_SECURITY_HEADERS, each with `always` so a 404 and the SPA fallback carry them too; and because nginx does
 * not inherit add_header into a location that sets its own, every such location in docker/nginx/default.conf includes
 * the snippet again. Drift in either direction is red here, before a container is ever built.
 */
import { describe, it, expect } from 'vitest'
import { STATIC_HOST_SECURITY_HEADERS } from './securityHeaders'

// Repo-root files outside the `@/` alias: the tokenContrast idiom (cwd-relative require, no @types/node, no deep import).
declare const require: (m: string) => unknown
const { readFileSync } = require('fs') as { readFileSync: (p: string, e: string) => string }
const snippet: string = readFileSync('docker/nginx/security-headers.conf', 'utf8')
const site: string = readFileSync('docker/nginx/default.conf', 'utf8')
const dockerfile: string = readFileSync('docker/Dockerfile', 'utf8')

const SNIPPET_PATH = '/etc/nginx/snippets/security-headers.conf'
// A real directive at line start: a commented-out `# include …` must not satisfy the guard (Opus lens, 03-12).
const INCLUDE_RE = /^\s*include \/etc\/nginx\/snippets\/security-headers\.conf;/m

// Parses every `add_header <name> "<value>" always;` line into a header map.
function parseAddHeaders(conf: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of conf.matchAll(/^\s*add_header\s+(\S+)\s+"([^"]*)"\s+always;\s*$/gm)) out[m[1]] = m[2]
  return out
}

// Splits the site config into its `location … { … }` blocks (one level deep, which is all this file has).
const LOCATION_RE = /^\s*(location[^{]*)\{([\s\S]*?)^\s*\}/gm
function locationBlocks(conf: string): { head: string; body: string }[] {
  return Array.from(conf.matchAll(LOCATION_RE), m => ({ head: m[1].trim(), body: m[2] }))
}

describe('docker/nginx/security-headers.conf', () => {
  it('carries exactly STATIC_HOST_SECURITY_HEADERS, each line with the always flag', () => {
    expect(parseAddHeaders(snippet)).toEqual({ ...STATIC_HOST_SECURITY_HEADERS })
    // Every add_header line parsed: none without `always`, none with an unquoted value.
    expect(snippet.match(/^\s*add_header/gm)?.length).toBe(Object.keys(STATIC_HOST_SECURITY_HEADERS).length)
  })

  it('never carries HSTS (a TLS-host header that lives on the terminating proxy)', () => {
    expect(/strict-transport-security/i.test(snippet)).toBe(false)
  })
})

describe('docker/nginx/default.conf', () => {
  it('includes the snippet at server level and again in every location that sets its own add_header', () => {
    const blocks = locationBlocks(site)
    expect(blocks.length).toBeGreaterThanOrEqual(3)
    const serverLevel = site.replace(LOCATION_RE, '')
    expect(serverLevel).toMatch(INCLUDE_RE)
    for (const b of blocks) {
      if (/add_header/.test(b.body)) expect(b.body, b.head).toMatch(INCLUDE_RE)
    }
  })

  it('listens on 8080 as the unprivileged image does, hides the version and falls back to index.html', () => {
    expect(site).toMatch(/listen 8080/)
    expect(site).toMatch(/server_tokens off;/)
    expect(site).toMatch(/try_files \$uri \$uri\/ \/index\.html;/)
  })
})

describe('docker/Dockerfile', () => {
  it('copies the snippet to the path the site config includes, into the runtime shared by both targets', () => {
    expect(dockerfile).toContain(`COPY docker/nginx/security-headers.conf ${SNIPPET_PATH}`)
    expect(dockerfile).toContain('COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf')
    expect(dockerfile).toMatch(/^FROM runtime AS app$/m)
    expect(dockerfile).toMatch(/^FROM runtime AS career$/m)
  })
})
