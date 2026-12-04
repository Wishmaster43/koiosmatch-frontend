/**
 * cspPlugin.test: the shared build-time CSP <meta> plugin (CAREERSITE-CSP-META-1): the insertion rule, the
 * build-only scope, and the wiring guard that BOTH Vite configs (admin app and career site) compose it with
 * their own policy builder instead of carrying a copy of the insertion rule.
 */
import { describe, it, expect } from 'vitest'
import { cspMetaPlugin } from './cspPlugin'

// Both Vite configs and the career client live outside the `@/` alias, so this gate reads them by their
// cwd-relative path through a locally-typed require (the tokenContrast idiom; this tsconfig carries no
// @types/node and a `../../` import would trip the deep-relative-import rule).
declare const require: (m: string) => unknown
const { readFileSync } = require('fs') as { readFileSync: (p: string, e: string) => string }
const adminConfig: string = readFileSync('vite.config.js', 'utf8')
const careerConfig: string = readFileSync('careersite/vite.config.ts', 'utf8')
const careerApi: string = readFileSync('careersite/src/api.ts', 'utf8')

describe('cspMetaPlugin', () => {
  it('is a build-only plugin named koios-csp', () => {
    const plugin = cspMetaPlugin("default-src 'self'")
    expect(plugin.name).toBe('koios-csp')
    expect(plugin.apply).toBe('build')
  })

  it('writes the meta tag right after the opening <head>, before the entry script, exactly once', () => {
    const html = [
      '<!doctype html>',
      '<html lang="nl">',
      '  <head>',
      '    <meta charset="UTF-8" />',
      '    <script type="module" src="/src/main.tsx"></script>',
      '  </head>',
      '  <body><div id="root"></div></body>',
      '</html>',
    ].join('\n')
    const out = cspMetaPlugin("default-src 'self'; frame-src 'none'").transformIndexHtml(html)
    expect(out).toBe(html.replace(
      '<head>',
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; frame-src 'none'" />`,
    ))
    expect(out.indexOf('Content-Security-Policy')).toBeLessThan(out.indexOf('<script'))
    expect(out.match(/Content-Security-Policy/g)).toHaveLength(1)
  })

  it('is wired into the admin build with the admin policy, without a second copy of the insertion rule', () => {
    expect(adminConfig).toMatch(/import \{ cspMetaPlugin \} from '\.\/src\/lib\/cspPlugin\.ts'/)
    expect(adminConfig).toMatch(/cspMetaPlugin\(buildCsp\(\{/)
    expect(adminConfig).toMatch(/plugins:\s*\[react\(\),\s*tailwindcss\(\),\s*cspPlugin\(env\)\]/)
    expect(adminConfig).not.toMatch(/transformIndexHtml|http-equiv/)
  })

  it('is wired into the career-site build with the career policy on the resolved API base', () => {
    expect(careerConfig).toMatch(/import \{ buildCareerCsp \} from '\.\.\/src\/lib\/csp\.ts'/)
    expect(careerConfig).toMatch(/import \{ cspMetaPlugin \} from '\.\.\/src\/lib\/cspPlugin\.ts'/)
    expect(careerConfig).toMatch(/import \{ resolveCareerApiBase \} from '\.\/src\/apiBase\.ts'/)
    expect(careerConfig).toMatch(
      /plugins:\s*\[react\(\),\s*cspMetaPlugin\(buildCareerCsp\(\{\s*apiBase:\s*resolveCareerApiBase\(env\.VITE_CAREER_API_URL\)\s*\}\)\)\]/,
    )
    expect(careerConfig).not.toMatch(/transformIndexHtml|http-equiv/)
  })

  it('lets the career client resolve its API base through the same helper the CSP uses (one origin, one source)', () => {
    expect(careerApi).toMatch(/import \{ resolveCareerApiBase \} from '\.\/apiBase'/)
    expect(careerApi).toMatch(/resolveCareerApiBase\(import\.meta\.env\.VITE_CAREER_API_URL\)/)
    expect(careerApi).not.toMatch(/koiosmatch-api\.test/)
  })
})
