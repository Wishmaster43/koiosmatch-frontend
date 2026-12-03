/**
 * window-scroll: the SCROLL-CONTAIN-1 guard. on every shell page the WINDOW itself never
 * scrolls (only <main> does). Danny 03-12 on Kandidaten-SM: the page scrolled past the
 * shell and jumped back; cause measured on Yesway: Tailwind `sr-only` keyboard buttons
 * (position: absolute) under the bar charts had no positioned ancestor, so they sat in
 * document coordinates (document 1822px on a 900px viewport) and made the window
 * scrollable. The fix is `relative` on main (DashboardLayout) and on the chart's button
 * wrapper (BarChartCard); this flow fails the moment any page stretches the document
 * again. Module pages a tenant lacks render the no-access page and simply pass.
 */
import { APP, expect, sleep } from '../lib.mjs'

// Page ids from components/layout/appPages.tsx: the core pages, the reports and the Shiftmanager mirror pages.
const ROUTES = ['dashboard', 'candidates', 'applications', 'vacancies', 'matches', 'opportunities', 'tasks', 'outreach',
  'customers', 'workflows', 'whatsapp', 'aiagents', 'reports.candidates', 'shiftmanager.candidates', 'shiftmanager.customers',
  'shiftmanager.locations', 'shiftmanager.departments', 'settings/integrations/shiftmanager', 'profile']

// Measure the document against the viewport after the page settled, then try to scroll the window.
const measure = () => {
  window.scrollTo(0, 100000)
  const maxScrollY = window.scrollY
  window.scrollTo(0, 0)
  return { docH: document.documentElement.scrollHeight, inner: innerHeight, maxScrollY, mainChildren: document.getElementById('main-content')?.children.length ?? 0 }
}

export async function windowScroll({ page }) {
  const original = page.viewportSize()
  // Short viewport: every chart page has content far below the fold, so a leak shows up.
  await page.setViewportSize({ width: 1280, height: 720 })
  const failures = []
  try {
    for (const route of ROUTES) {
      await page.goto(`${APP}/#${route}`, { waitUntil: 'domcontentloaded' })
      await sleep(3000)
      const m = await page.evaluate(measure)
      if (m.mainChildren === 0) failures.push(`${route}: main rendered nothing`)
      if (m.docH > m.inner + 1 || m.maxScrollY > 0) failures.push(`${route}: window scrolls (document ${m.docH}px on a ${m.inner}px viewport, scrollY max ${m.maxScrollY})`)
    }
  } finally {
    if (original) await page.setViewportSize(original)
  }
  expect(failures.length === 0, failures.join(' | '))
}
