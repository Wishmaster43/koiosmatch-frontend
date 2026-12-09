/**
 * configPanelSmSyncPages.test — SM-SYNC-PAGES-1: a step whose output carries
 * sm_sync.progress renders the "n of m pages" badge in its execution tab, and a step
 * without a page total renders no badge. Real i18n is initialised (mirrors
 * configPanelWaWeb.test.tsx) so the plural key renders.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import i18n from '@/i18n'
import ConfigPanel from './ConfigPanel'
import type { FlowNode } from '@/types/workflow'

// The rendered tree fires lookup requests this test never awaits; the stub rejects without the client's logging (TEARDOWN-LOG-1).
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual('@/lib/api')
  const offline = () => Promise.reject(new Error('network disabled in this test'))
  return { ...actual, default: { get: vi.fn(offline), post: vi.fn(offline), put: vi.fn(offline), patch: vi.fn(offline), delete: vi.fn(offline), request: vi.fn(offline) } }
})
vi.mock('./fieldControls/useLookupOptions', () => ({
  useLookupOptions: () => ({ opts: [], error: false, loading: false, retry: vi.fn() }),
}))

// Renders the panel for one node and opens its execution tab.
function openExecution(output: unknown) {
  const node: FlowNode = { id: 'n1', position: { x: 0, y: 0 }, data: { type: 'sm_sync_shifts', config: {}, output } }
  render(<I18nextProvider i18n={i18n}><ConfigPanel node={node} onUpdate={vi.fn()} onDelete={vi.fn()} /></I18nextProvider>)
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(i18n.t('workflows:config.tabExecution')) }))
}

describe('ConfigPanel · Shiftmanager page progress badge', () => {
  it('renders the n-of-m pages badge when the step output carries sm_sync.progress', () => {
    openExecution({ sm_sync: { synced: 120, progress: { pages_done: 12, pages_total: 37, chunk: 1 } } })
    expect(screen.getByTestId('sm-sync-pages')).toHaveTextContent(i18n.t('smSync.pages', { ns: 'workflows', count: 37, done: 12, total: 37 }))
  })

  it('renders no badge for an output without a page total', () => {
    openExecution({ sm_sync: { synced: 120 } })
    expect(screen.queryByTestId('sm-sync-pages')).not.toBeInTheDocument()
  })
})
