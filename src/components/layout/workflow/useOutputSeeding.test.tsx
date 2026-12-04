/**
 * useOutputSeeding — seeds node outputs from a finished LIVE run (with one failure toast) and, since
 * WFOUTPUT-1, from the newest finished run adopted on open (silently, once; a live run wins).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useOutputSeeding, seedOutputsFromSteps } from './useOutputSeeding'
import { notifyError } from '@/lib/notify'
import type { FlowNode } from '@/types/workflow'
import type { RunRow } from '@/types/reports'

vi.mock('@/lib/notify', () => ({ notifyError: vi.fn() }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }))

const nodes = [{ id: 'n1', data: {} }, { id: 'n2', data: {} }] as unknown as FlowNode[]

// Applies the hook's updater to the fixture so a test can read the seeded nodes back.
function capture() {
  let latest = nodes
  const setNodes = vi.fn((updater: (nds: FlowNode[]) => FlowNode[]) => { latest = updater(latest) })
  return { setNodes, get: () => latest }
}

beforeEach(() => vi.clearAllMocks())

describe('seedOutputsFromSteps', () => {
  it('copies each step output onto the node with the same id and leaves steps without output alone', () => {
    const out = seedOutputsFromSteps(nodes, [{ step_id: 'n1', output: { a: 1 } }, { step_id: 'n2' }])
    expect(out[0].data.output).toEqual({ a: 1 })
    expect(out[1].data).not.toHaveProperty('output')
  })
})

describe('useOutputSeeding', () => {
  it('a finished LIVE run seeds the outputs and toasts a failed step exactly once', () => {
    const live: RunRow = { id: 'r1', status: 'failed', steps: [{ step_id: 'n1', status: 'failed', output: { x: 1 }, error_message: 'boom' }] }
    const c = capture()
    const { rerender } = renderHook(({ run }: { run: RunRow }) => useOutputSeeding(run, c.setNodes), { initialProps: { run: live } })
    expect(c.get()[0].data.output).toEqual({ x: 1 })
    expect(notifyError).toHaveBeenCalledTimes(1)
    rerender({ run: { ...live } })
    expect(notifyError).toHaveBeenCalledTimes(1)
  })

  it('WFOUTPUT-1: the finished run adopted on open seeds the outputs silently and only once', () => {
    const historical: RunRow = { id: 'r0', status: 'failed', step_results: [{ step_id: 'n2', status: 'failed', output: { y: 2 }, error_message: 'old' }] }
    const c = capture()
    const { rerender } = renderHook(({ hist }: { hist: RunRow | null }) => useOutputSeeding(null, c.setNodes, hist), { initialProps: { hist: historical } })
    expect(c.get()[1].data.output).toEqual({ y: 2 })
    expect(notifyError).not.toHaveBeenCalled()
    rerender({ hist: { ...historical } })
    expect(c.setNodes).toHaveBeenCalledTimes(1)
  })

  it('a live run that already seeded wins over the adopted historical run', () => {
    const live: RunRow = { id: 'r1', status: 'success', steps: [{ step_id: 'n1', status: 'success', output: { fresh: true } }] }
    const historical: RunRow = { id: 'r0', status: 'success', step_results: [{ step_id: 'n1', status: 'success', output: { stale: true } }] }
    const c = capture()
    renderHook(() => useOutputSeeding(live, c.setNodes, historical))
    expect(c.get()[0].data.output).toEqual({ fresh: true })
  })
})
