/**
 * configPanelSampleCapped.test (SM-LIMIT-DEFAULT-1, batch Y): the execution tab labels a Shiftmanager preview the test
 * route clamped (node.data.outputMeta from useWorkflowGraph.handleNodeRun) and says nothing for an uncapped output.
 * Real i18n instance (the sentence is the assertion).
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
// The two lookup fields of the step (connection, status) are not under test: no request leaves the hook.
vi.mock('./fieldControls/useLookupOptions', () => ({
  useLookupOptions: () => ({ opts: [], error: false, loading: false, retry: vi.fn() }),
}))

const rows = Array.from({ length: 25 }, (_, i) => ({ id: i + 1 }))
const capped: FlowNode = {
  id: 'n1', position: { x: 0, y: 0 },
  data: { type: 'sm_candidates', config: {}, output: rows, outputMeta: { sampleCapped: true, sampleCap: 25 } },
}
const openExecutionTab = (node: FlowNode) => {
  render(<I18nextProvider i18n={i18n}><ConfigPanel node={node} onUpdate={() => {}} onDelete={() => {}} /></I18nextProvider>)
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(i18n.t('workflows:config.tabExecution')) }))
}
const cappedText = () => i18n.t('workflows:config.testSampleCapped', { cap: 25 })

describe('ConfigPanel · execution tab labels a capped Shiftmanager preview', () => {
  it('renders the capped sentence with the cap from the test answer', () => {
    openExecutionTab(capped)
    expect(screen.getByText(cappedText())).toBeInTheDocument()
    expect(cappedText()).not.toBe('config.testSampleCapped')
  })

  it('renders no capped sentence for an uncapped output', () => {
    openExecutionTab({ ...capped, data: { ...capped.data, outputMeta: undefined } })
    expect(screen.getByText(i18n.t('workflows:config.itemsCount', { count: 25 }))).toBeInTheDocument()
    expect(screen.queryByText(cappedText())).toBeNull()
  })
})
