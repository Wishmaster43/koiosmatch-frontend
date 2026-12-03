/**
 * useWorkflowGraph — unit tests for the extracted graph-mutation hook (ARCH-01
 * split of useWorkflowEditor, §3). Covers the CONSENT-BEHOUD-1 edge-data
 * preservation rule (now centralised in workflowEditorUtils.mkEdgePreservingData)
 * across all three sites that re-link edges: router splice (onConnect), module
 * insert-on-edge (insertModule) and node delete-and-relink (deleteNode) — this
 * is the regression test the split's acceptance criteria call for.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { StrictMode } from 'react'
import { renderHook, act, waitFor } from '@testing-library/react'
import type { Connection } from '@xyflow/react'
import { useWorkflowGraph } from './useWorkflowGraph'
import type { Workflow, WorkflowStep } from '@/types/workflow'
import api from '@/lib/api'
import { notifyError } from '@/lib/notify'

// WORKFLOW-422: mock the module-level `api` import used by handleNodeRun's
// dynamic import('@/lib/api') — vi.mock hoists so the dynamic import resolves
// to this same mock.
vi.mock('@/lib/api', () => ({ default: { post: vi.fn() } }))
// WORKFLOW-422: keep the i18n fallback quiet in tests (no i18next instance is
// booted in this suite) while still returning the key so we can assert on it.
vi.mock('react-i18next', async () => {
  const actual = await vi.importActual<typeof import('react-i18next')>('react-i18next')
  return { ...actual, useTranslation: () => ({ t: (k: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? k, i18n: { language: 'nl' } }) }
})
vi.mock('@/lib/notify', () => ({ notifyError: vi.fn() }))
const mockedPost = vi.mocked(api.post)

afterEach(() => { vi.clearAllMocks() })

const wf = (steps: WorkflowStep[]): Workflow =>
  ({ id: 'w1', name: 'wf', trigger: 'Manual', status: 'draft', steps })

const conn = (source: string, target: string): Connection => ({ source, target, sourceHandle: null, targetHandle: null })

// A fixed, recognisable filter payload — asserted to survive every re-link.
const CONSENT_FILTERS = { conditions: [{ field: 'whatsapp_consent', operator: '=', value: 'true' }], logic: 'AND' as const }

describe('useWorkflowGraph · CONSENT-BEHOUD-1 (edge data survives every re-link)', () => {
  it('router splice (onConnect on an already-targeted node) keeps the existing incoming edge data', async () => {
    const { result } = renderHook(() => useWorkflowGraph({
      workflow: wf([
        { id: 'n1', type: 'candidates', config: {}, position: { x: 0, y: 180 }, next: [{ target: 'n2' }] },
        { id: 'n2', type: 'email', config: {}, position: { x: 220, y: 180 } },
      ]),
    }))
    await waitFor(() => expect(result.current.edges).toHaveLength(1))
    act(() => result.current.saveEdgeFilter(result.current.edges[0].id, CONSENT_FILTERS, 'Consent'))
    expect(result.current.edges[0].data?.filters).toEqual(CONSENT_FILTERS)

    // A second source connects to n2, which already has an incoming edge — a router splices in.
    act(() => result.current.onConnect(conn('n3', 'n2')))
    const relinked = result.current.edges.find(e => e.target !== 'n2' && e.data?.filters)
    expect(relinked?.data?.filters).toEqual(CONSENT_FILTERS)
  })

  it('insertModule on an edge keeps that edge data on the upstream half of the split', async () => {
    const { result } = renderHook(() => useWorkflowGraph({
      workflow: wf([
        { id: 'n1', type: 'candidates', config: {}, position: { x: 0, y: 180 }, next: [{ target: 'n2' }] },
        { id: 'n2', type: 'email', config: {}, position: { x: 220, y: 180 } },
      ]),
    }))
    await waitFor(() => expect(result.current.edges).toHaveLength(1))
    const edgeId = result.current.edges[0].id
    act(() => result.current.saveEdgeFilter(edgeId, CONSENT_FILTERS, 'Consent'))

    act(() => result.current.insertModule('whatsapp', edgeId))
    const upstreamHalf = result.current.edges.find(e => e.source === 'n1')
    expect(upstreamHalf?.data?.filters).toEqual(CONSENT_FILTERS)
  })

  it('deleteNode re-links around the removed node and keeps the incoming edge data', async () => {
    const { result } = renderHook(() => useWorkflowGraph({
      workflow: wf([
        { id: 'n1', type: 'candidates', config: {}, position: { x: 0, y: 180 }, next: [{ target: 'n2' }] },
        { id: 'n2', type: 'router', config: {}, position: { x: 220, y: 180 }, next: [{ target: 'n3' }] },
        { id: 'n3', type: 'email', config: {}, position: { x: 440, y: 180 } },
      ]),
    }))
    await waitFor(() => expect(result.current.edges).toHaveLength(2))
    const inEdgeId = result.current.edges.find(e => e.target === 'n2')!.id
    act(() => result.current.saveEdgeFilter(inEdgeId, CONSENT_FILTERS, 'Consent'))

    act(() => result.current.deleteNode('n2'))
    expect(result.current.edges).toHaveLength(1)
    expect(result.current.edges[0]).toMatchObject({ source: 'n1', target: 'n3' })
    expect(result.current.edges[0].data?.filters).toEqual(CONSENT_FILTERS)
  })
})

describe('useWorkflowGraph · start-node resolution', () => {
  it('firstNodeId defaults to the leftmost node without an incoming edge, overridable via setStartNodeId', async () => {
    const { result } = renderHook(() => useWorkflowGraph({
      workflow: wf([
        { id: 'n1', type: 'candidates', config: {}, position: { x: 0, y: 180 }, next: [{ target: 'n2' }] },
        { id: 'n2', type: 'email', config: {}, position: { x: 220, y: 180 } },
      ]),
    }))
    await waitFor(() => expect(result.current.edges).toHaveLength(1))
    expect(result.current.firstNodeId).toBe('n1')
    act(() => result.current.setStartNodeId('n2'))
    expect(result.current.firstNodeId).toBe('n2')
  })
})

// WORKFLOW-422 (Danny 09-09, "Kan niet via whatsapp web berichten versturen via
// de agent"): a test-module 422 must reach the node's output panel AND toast,
// with the SAME extracted string.
describe('useWorkflowGraph · handleNodeRun surfaces a 422 reason', () => {
  it('a rejected test-module POST puts the server message on the node output AND toasts it', async () => {
    mockedPost.mockRejectedValue({ response: { status: 422, data: { message: 'Geen actief WhatsApp-nummer.' } } })
    const onNodeRunOutput = vi.fn()
    const { result } = renderHook(() => useWorkflowGraph({
      workflow: wf([
        { id: 'n1', type: 'whatsapp', config: {}, position: { x: 0, y: 0 } },
      ]),
      onNodeRunOutput,
    }))

    await act(async () => { await result.current.handleNodeRun('n1', { type: 'whatsapp', config: {} }) })

    expect(mockedPost).toHaveBeenCalledWith(
      '/workflows/test-module',
      { module_type: 'whatsapp', config: {} },
      { quietStatuses: [422] },
    )
    const node = result.current.nodes.find(n => n.id === 'n1')
    expect(node?.data.output).toEqual({ error: 'Geen actief WhatsApp-nummer.' })
    expect(onNodeRunOutput).toHaveBeenCalledWith('n1', { error: 'Geen actief WhatsApp-nummer.' })
    expect(notifyError).toHaveBeenCalledWith('Geen actief WhatsApp-nummer.')
  })

  // AVOND4-12 (CMBE c253fac6): the three wa_web config states answer 200 with
  // `no_recipients`/`reason`/`message` next to a zero-count output — the sentence
  // must reach the node output; it is an honest preview, never an error toast.
  it('a 200 no_recipients answer keeps reason and message on the node output without toasting', async () => {
    mockedPost.mockResolvedValue({ data: { output: { whatsapp_sent: 0, whatsapp_queued: 0 }, no_recipients: true, reason: 'no_device', message: 'Testvoorbeeld: Geen apparaat gekozen.' } })
    const onNodeRunOutput = vi.fn()
    const { result } = renderHook(() => useWorkflowGraph({
      workflow: wf([
        { id: 'n1', type: 'whatsapp_send', config: { channel: 'wa_web' }, position: { x: 0, y: 0 } },
      ]),
      onNodeRunOutput,
    }))

    await act(async () => { await result.current.handleNodeRun('n1', { type: 'whatsapp_send', config: { channel: 'wa_web' } }) })

    const expected = { whatsapp_sent: 0, whatsapp_queued: 0, no_recipients: true, reason: 'no_device', message: 'Testvoorbeeld: Geen apparaat gekozen.' }
    expect(result.current.nodes.find(n => n.id === 'n1')?.data.output).toEqual(expected)
    expect(onNodeRunOutput).toHaveBeenCalledWith('n1', expected)
    expect(notifyError).not.toHaveBeenCalled()
  })

  it('ONIX N-007: two synchronous run calls on the same node POST once', async () => {
    let resolvePost: (v: unknown) => void = () => {}
    mockedPost.mockReturnValueOnce(new Promise(resolve => { resolvePost = resolve }))
    const { result } = renderHook(() => useWorkflowGraph({ workflow: wf([{ id: 'n1', type: 'candidates', config: {}, position: { x: 0, y: 0 } }]) }))
    let first: Promise<void> = Promise.resolve()
    let second: Promise<void> = Promise.resolve()
    act(() => {
      first = result.current.handleNodeRun('n1', { type: 'candidates', config: {} })
      second = result.current.handleNodeRun('n1', { type: 'candidates', config: {} })
    })
    await act(async () => { resolvePost({ data: { output: [{ id: 1 }] } }) })
    await act(async () => { await Promise.all([first, second]) })
    expect(mockedPost).toHaveBeenCalledTimes(1)
    expect(mockedPost).toHaveBeenCalledWith('/workflows/test-module', { module_type: 'candidates', config: {} }, expect.anything())
  })

  it('a plain 200 answer still unwraps `output` as before', async () => {
    mockedPost.mockResolvedValue({ data: { output: [{ id: 1 }] } })
    const { result } = renderHook(() => useWorkflowGraph({ workflow: wf([{ id: 'n1', type: 'candidates', config: {}, position: { x: 0, y: 0 } }]) }))
    await act(async () => { await result.current.handleNodeRun('n1', { type: 'candidates', config: {} }) })
    expect(result.current.nodes.find(n => n.id === 'n1')?.data.output).toEqual([{ id: 1 }])
  })

  // SM-LIMIT-DEFAULT-1 (batch Y): the test route says when it clamped a Shiftmanager preview (sample_capped + sample_cap);
  // the node keeps that beside its output, and an uncapped answer (false / null, every other module) leaves no meta.
  it('keeps sample_capped and sample_cap on the node as outputMeta, and clears it on an uncapped answer', async () => {
    mockedPost.mockResolvedValueOnce({ data: { output: [{ id: 1 }, { id: 2 }], sample_capped: true, sample_cap: 25 } })
    const { result } = renderHook(() => useWorkflowGraph({ workflow: wf([{ id: 'n1', type: 'sm_candidates', config: {}, position: { x: 0, y: 0 } }]) }))
    await act(async () => { await result.current.handleNodeRun('n1', { type: 'sm_candidates', config: {} }) })
    expect(result.current.nodes.find(n => n.id === 'n1')?.data.output).toEqual([{ id: 1 }, { id: 2 }])
    expect(result.current.nodes.find(n => n.id === 'n1')?.data.outputMeta).toEqual({ sampleCapped: true, sampleCap: 25 })
    mockedPost.mockResolvedValueOnce({ data: { output: [{ id: 1 }], sample_capped: false, sample_cap: null } })
    await act(async () => { await result.current.handleNodeRun('n1', { type: 'sm_candidates', config: {} }) })
    expect(result.current.nodes.find(n => n.id === 'n1')?.data.outputMeta).toBeUndefined()
  })
})

// WORKFLOW-CONNECT-SPLICE-1 (smoke 21-11): the FAB append already draws A→B, so the editor's edge drag between the
// same two nodes used to hit the router splice, which minted its router inside a state updater; under StrictMode
// that left a second, dangling router node that the BE refuses as a second start (VERTREKMODULE-1).
describe('useWorkflowGraph · onConnect is pure and idempotent (WORKFLOW-CONNECT-SPLICE-1)', () => {
  const twoNodes = () => wf([
    { id: 'n1', type: 'customers', config: {}, position: { x: 80, y: 180 }, next: [{ target: 'n2' }] },
    { id: 'n2', type: 'candidates_fetch', config: {}, position: { x: 300, y: 180 } },
  ])

  it('a drag that repeats an existing edge is a no-op: no router, no duplicate edge', async () => {
    const { result } = renderHook(() => useWorkflowGraph({ workflow: twoNodes() }))
    await waitFor(() => expect(result.current.edges).toHaveLength(1))
    act(() => result.current.onConnect(conn('n1', 'n2')))
    expect(result.current.edges.map(e => [e.source, e.target])).toEqual([['n1', 'n2']])
    expect(result.current.nodes.map(n => n.data.type)).toEqual(['customers', 'candidates_fetch'])
  })

  it('a second source onto an already-targeted node splices exactly ONE router with the existing edge data kept, also under StrictMode', async () => {
    const { result } = renderHook(() => useWorkflowGraph({ workflow: wf([
      { id: 'n1', type: 'customers', config: {}, position: { x: 80, y: 180 }, next: [{ target: 'n2' }] },
      { id: 'n2', type: 'candidates_fetch', config: {}, position: { x: 300, y: 180 } },
      { id: 'n3', type: 'vacancies', config: {}, position: { x: 80, y: 400 } },
    ]) }), { wrapper: StrictMode })
    await waitFor(() => expect(result.current.edges).toHaveLength(1))
    // CONSENT-BEHOUD-1 under StrictMode too: the existing edge's filter must ride onto the n1 → router edge.
    act(() => result.current.saveEdgeFilter(result.current.edges[0].id, CONSENT_FILTERS, 'Consent'))
    act(() => result.current.onConnect(conn('n3', 'n2')))
    const routers = result.current.nodes.filter(n => n.data.type === 'router')
    expect(routers).toHaveLength(1)
    const r = routers[0].id
    expect(result.current.edges.map(e => [e.source, e.target]).sort()).toEqual([['n1', r], ['n3', r], [r, 'n2']].sort())
    expect(result.current.edges.find(e => e.source === 'n1' && e.target === r)?.data?.filters).toEqual(CONSENT_FILTERS)
    // only the two sources lack an incoming edge: no dangling router the BE would read as a second start
    const targeted = new Set(result.current.edges.map(e => e.target))
    expect(result.current.nodes.filter(n => !targeted.has(n.id)).map(n => n.id).sort()).toEqual(['n1', 'n3'])
  })
})
