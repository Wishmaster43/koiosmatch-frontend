/**
 * Smoke-suite runner — boots one logged-in session and runs every flow against the
 * REAL app + API. Red = a real finding (the whole point). Usage:
 *   npm run smoke            → all flows
 *   npm run smoke boards     → only flows whose name contains "boards"
 * Requires: Vite dev server on :5173 + Herd API + seeded dev DB.
 */
import { boot, API, APP, pageState } from './lib.mjs'
import { pagesRender, drillDowns } from './flows/nav.mjs'
import { boardsDrag } from './flows/boards.mjs'
import { statusWithReason, archiveAndFindBack, noteWithChannel, superSearch } from './flows/candidates.mjs'
import { mfaLifecycle } from './flows/mfa.mjs'
import { pagination } from './flows/pagination.mjs'
import { drilldownRender } from './flows/drilldown-render.mjs'
import { naadContract } from './flows/naad-contract.mjs'
import { workflowEditorGraph } from './flows/workflow-editor.mjs'
import { reportDeeplinkDrill } from './flows/report-deeplink.mjs'
import { minWidth } from './flows/min-width.mjs'
import { windowScroll } from './flows/window-scroll.mjs'

const FLOWS = [
  ['pages-render', pagesRender],
  ['drill-downs', drillDowns],
  ['boards-drag', boardsDrag],
  ['status-with-reason', statusWithReason],
  ['note-with-channel', noteWithChannel],
  ['super-search', superSearch],
  ['mfa-lifecycle', mfaLifecycle],
  ['pagination', pagination],
  ['drilldown-render', drilldownRender],
  ['naad-contract', naadContract],
  ['workflow-editor', workflowEditorGraph],
  ['report-deeplink', reportDeeplinkDrill],
  ['min-width', minWidth],
  ['window-scroll', windowScroll],
  ['archive-and-find-back', archiveAndFindBack], // last: it mutates the list
]

const filter = process.argv[2]
// Pre-check: is the API even up? (13-07: a wedged PHP-FPM pool made every flow
// fail on the login timeout — this turns that into one unambiguous line.)
try {
  const res = await fetch(`${API.replace(/\/api$/, '')}/sanctum/csrf-cookie`, { signal: AbortSignal.timeout(8000) })
  if (res.status >= 500) throw new Error(`status ${res.status}`)
} catch (e) {
  console.error(`✗ API is NOT reachable (${e?.message}) — start/restore the backend and run again.`)
  process.exit(2)
}

const ctx = await boot()
const results = []

for (const [name, fn] of FLOWS) {
  if (filter && !name.includes(filter)) continue
  const t0 = Date.now()
  try {
    await fn(ctx)
    results.push([name, true, Date.now() - t0, ''])
    console.log(`✓ ${name} (${Date.now() - t0}ms)`)
  } catch (e) {
    results.push([name, false, Date.now() - t0, String(e.message ?? e)])
    console.log(`✗ ${name}\n    ${String(e.message ?? e).slice(0, 500)}`)
    // What the page showed when the flow died (route, login form, sidebar, dialogs): the 22-11 runs had
    // five "sidebar button not found" reds in a row and no way to tell a lost session from a slow shell.
    console.log(`    page: ${JSON.stringify(await pageState(ctx.page))}`)
  }
  // Reset error window between flows so one failure doesn't bleed into the next.
  ctx.errors.length = 0
  // Reset PAGE state too (20-09: report-deeplink failed mid-flow with its drill
  // drawer still open, and the next flow's sidebar click timed out behind it —
  // a collateral red that read as a second finding). Escape closes any overlay,
  // a fresh root navigation leaves no drawer, dialog or filter behind.
  try { await ctx.page.keyboard.press('Escape'); await ctx.page.goto(APP, { waitUntil: 'networkidle' }) } catch { /* the next flow navigates itself anyway */ }
}

await ctx.browser.close()
const failed = results.filter(r => !r[1])
console.log(`\n===== SMOKE: ${results.length - failed.length}/${results.length} green =====`)
process.exit(failed.length ? 1 : 0)
