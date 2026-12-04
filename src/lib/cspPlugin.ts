/**
 * cspPlugin: the ONE Vite plugin that writes a production Content-Security-Policy <meta> into an app's
 * index.html at build time. Shared by the admin app (vite.config.js, policy from buildCsp) and the public
 * career site (careersite/vite.config.ts, policy from buildCareerCsp; CAREERSITE-CSP-META-1), so the
 * insertion rule exists once (CLONE-BY-CONSTRUCTION-1). Build-only: dev keeps no CSP because Vite's HMR
 * client needs an inline-script / eval-ish runtime a strict policy would break, and the dev server never
 * serves real tenant data. `frame-ancestors` never travels here (a <meta> CSP ignores it): that is the
 * static host's response header (src/lib/securityHeaders.ts).
 */

// The plugin shape Vite accepts (name + apply + the index.html hook); own type so this module and its
// test need no Vite import, structurally assignable to Vite's Plugin.
export interface CspMetaPlugin {
  name: string
  apply: 'build'
  transformIndexHtml: (html: string) => string
}

// Returns the build-only plugin that writes the given policy as a <meta> tag.
export function cspMetaPlugin(policy: string): CspMetaPlugin {
  const tag = `<meta http-equiv="Content-Security-Policy" content="${policy}" />`
  return {
    name: 'koios-csp',
    apply: 'build',
    // Insert right after the opening <head> tag (not before </head>): a meta-delivered CSP only governs
    // parsing from the point it appears, and the entry <script type="module"> plus every modulepreload
    // link follows immediately in the built HTML; appending at </head> left the app's own entry graph
    // outside the policy.
    transformIndexHtml(html: string): string {
      return html.replace(/<head>/, `<head>\n    ${tag}`)
    },
  }
}
