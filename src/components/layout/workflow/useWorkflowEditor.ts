/**
 * useWorkflowEditor — thin composer for WorkflowCanvasEditor: wires the graph
 * (useWorkflowGraph), the trigger/save/dirty-check state (useWorkflowTrigger),
 * the side-panel visibility (useWorkflowPanels) and run control
 * (useWorkflowRunControl) into the one flat props object the JSX renders.
 * ARCH-01 split (§3, at ~400 lines): each concern now lives in its own hook —
 * this file only composes them and merges live-run status onto the nodes.
 */
import { useMemo, useCallback, useState } from 'react'
import { useWorkflowRunControl } from './useWorkflowRunControl'
import { TERMINAL } from './useWorkflowRun'
import { useOutputSeeding } from './useOutputSeeding'
import { useWorkflowGraph } from './useWorkflowGraph'
import { useWorkflowPanels } from './useWorkflowPanels'
import { useWorkflowTrigger } from './useWorkflowTrigger'
import type { Workflow } from '@/types/workflow'

// Pure helpers extracted to workflowEditorUtils (§3, split at ~400 lines); re-exported
// here so existing test imports (`from './useWorkflowEditor'`) keep working unchanged.
export { flattenSample, buildVarFields, computeWorkflowSnapshot } from './workflowEditorUtils'

// Owns the full editor session for one workflow: graph state, trigger config, run
// control and dirty-checking, returned as one flat props object for the JSX to render.
export function useWorkflowEditor({ workflow, onSave, initialRunId = null }: {
  workflow: Workflow
  // RUN-SAVES-FIRST-1: may report failure (false) so Run never fires after a refused save.
  onSave: (updated: Workflow, closeAfter?: boolean) => void | boolean | Promise<void | boolean>
  // RUN-CONTROL-1: open the editor already focused on an active run (the 409
  // "already running" path from the list page) — the logs panel opens on it.
  initialRunId?: string | number | null
}) {
  const panels = useWorkflowPanels({ initialRunId })
  const { setOutputState } = panels

  // A node test-run's output goes to the panels hook's output viewer — routed via
  // this callback so useWorkflowGraph never needs to know about panels. Memoized on
  // `setOutputState` (a stable useState setter, destructured so eslint's
  // exhaustive-deps can see it is a plain identifier rather than a member
  // expression): `handleNodeRun` in useWorkflowGraph depends on this callback and
  // is published as a React context value (NodeRunContext) consumed by every
  // canvas node, so an inline arrow here would re-create it — and every node — on
  // every editor render, e.g. each workflow-name keystroke.
  const handleNodeRunOutput = useCallback(
    (nodeId: string, output: unknown) => setOutputState({ nodeId, output }),
    [setOutputState],
  )
  const graph = useWorkflowGraph({ workflow, onNodeRunOutput: handleNodeRunOutput })

  const trigger = useWorkflowTrigger({
    workflow, nodes: graph.nodes, edges: graph.edges,
    initialNodes: graph.initialNodes, initialEdges: graph.initialEdges, onSave,
  })

  // Run lifecycle (start/stop/poll/409-conflict) — extracted to its own hook
  // (§3, split at ~400 lines) since this composer stays focused on wiring.
  const {
    running, runError, setRunError, runBudget, runningNodeId,
    activeRunId, liveRun, liveRunActive, runConflict, handleStopped, handleRun, lastRun,
  } = useWorkflowRunControl({ workflowId: workflow.id, initialRunId, onRunStarted: panels.openLogsOnRun })

  // Run-viewer output-seeding (extracted hook): once the polled run is terminal,
  // copies each step's output onto its matching node so the VariablePicker and the
  // ConfigPanel "Uitvoering" tab (OutputTree) get real data instead of only whatever
  // a manual per-node test-run produced.
  useOutputSeeding(liveRun, graph.setNodes, lastRun)

  // WF-R3: map the polled run's steps (step_id → status) onto the nodes so the
  // canvas shows real per-step progress (running/success/failed) live.
  // NODE-PROGRESS-1 (Danny 23-07): also carry the live {done,total} loop progress
  // + the finished item count, so the node ring renders a Make-style progress arc
  // with a counter badge ("38") instead of only a glow.
  const stepLive = useMemo(() => {
    const status: Record<string, string> = {}
    const progress: Record<string, { done: number; total: number }> = {}
    const itemsTotal: Record<string, number> = {}
    // RUN-INSPECTOR-1b: the step's own db id (RunStep.id), keyed by node id
    // (step_id), so the canvas can open the inspector for that exact step.
    const inspectStepId: Record<string, string | number> = {}
    // Whether the polled run is still live: once it reaches a terminal state the
    // poll stops, so a sub-100% arc could never fill further — the canvas then
    // shows only the badge, never a frozen partial ring.
    const runActive = liveRun != null && !TERMINAL.has(String(liveRun.status))
    ;(liveRun?.steps ?? []).forEach(s => {
      const id = s.step_id != null ? String(s.step_id) : undefined
      if (!id) return
      // RING-SPIN-2 (SM-SYNC-PAGES-1 continue_self): between two chunks the engine parks a step as
      // `pending` with its progress kept; while the run is live that step is still working, so the
      // canvas keeps its running ring instead of dropping to the queued state.
      const parkedMidway = s.status === 'pending' && runActive && (s.progress?.done ?? 0) > 0
      if (s.status) status[id] = parkedMidway ? 'running' : String(s.status)
      if (s.progress && s.progress.total > 0) progress[id] = s.progress
      if (typeof s.items_total === 'number') itemsTotal[id] = s.items_total
      if (s.id != null) inspectStepId[id] = s.id
    })
    return { status, progress, itemsTotal, runActive, inspectStepId }
  }, [liveRun])

  // RUN-INSPECTOR-1b: which run+step the canvas node's status marker currently
  // inspects — null while no RunStepInspectorPanel is open.
  const [inspecting, setInspecting] = useState<{ runId: string | number; stepId: string | number; nodeId: string } | null>(null)
  // Looks up a run's step entry by the canvas node id (step_id), for the
  // canvas node click handler below and for callers that need the raw step.
  const stepForNode = useCallback(
    (nodeId: string) => (liveRun?.steps ?? []).find(s => String(s.step_id) === String(nodeId)) ?? null,
    [liveRun],
  )

  const nodesWithFirst = graph.nodes.map(n => {
    const inspectStepId = stepLive.inspectStepId[n.id]
    const runId = liveRun?.id
    return {
      ...n,
      data: {
        ...n.data,
        isFirst: n.id === graph.firstNodeId,
        isRunning: n.id === runningNodeId || stepLive.status[n.id] === 'running',
        status: stepLive.status[n.id],
        progress: stepLive.progress[n.id] ?? null,
        itemsTotal: stepLive.itemsTotal[n.id] ?? null,
        runActive: stepLive.runActive,
        inspectStepId: inspectStepId ?? null,
        // Only present when a real step id + run id are known, so a node
        // without a run status never grows an inspect affordance.
        onInspect: (inspectStepId != null && runId != null)
          ? () => setInspecting({ runId, stepId: inspectStepId, nodeId: n.id })
          : undefined,
      },
    }
  })

  return {
    edges: graph.edges, onNodesChange: graph.onNodesChange, onEdgesChange: graph.onEdgesChange,
    onConnect: graph.onConnect, nodesWithFirst, selectedNode: graph.selectedNode, setSelectedNodeId: graph.setSelectedNodeId,
    name: trigger.name, setName: trigger.setName, trigger: trigger.trigger, setTrigger: trigger.setTrigger,
    scheduleConfig: trigger.scheduleConfig, setScheduleConfig: trigger.setScheduleConfig,
    status: trigger.status, setStatus: trigger.setStatus, serverStatus: trigger.serverStatus,
    isInterview: trigger.isInterview, setIsInterview: trigger.setIsInterview,
    saved: trigger.saved, saving: trigger.saving, running, runError, runBudget, setRunError,
    showSchedule: panels.showSchedule, setShowSchedule: panels.setShowSchedule,
    widePanelActive: panels.widePanelActive, setWidePanelActive: panels.setWidePanelActive,
    showLogs: panels.showLogs, setShowLogs: panels.setShowLogs,
    liveRun, activeRunId, liveRunActive, runConflict, handleStopped,
    pickerState: panels.pickerState, setPickerState: panels.setPickerState,
    filterState: panels.filterState, setFilterState: panels.setFilterState,
    outputState: panels.outputState, setOutputState: panels.setOutputState,
    inspecting, setInspecting, stepForNode,
    firstNodeId: graph.firstNodeId, setStartNodeId: graph.setStartNodeId, startInvalid: graph.startInvalid,
    getUpstreamVariables: graph.getUpstreamVariables,
    handleEdgeAdd: panels.handleEdgeAdd, handleEdgeDelete: graph.handleEdgeDelete,
    handleEdgeFilter: panels.handleEdgeFilter, saveEdgeFilter: graph.saveEdgeFilter, handleNodeRun: graph.handleNodeRun,
    insertModule: graph.insertModule, addRouterBranch: graph.addRouterBranch, updateNodeConfig: graph.updateNodeConfig,
    deleteNode: graph.deleteNode, handleSave: trigger.handleSave, handleRun, isDirty: trigger.isDirty,
  }
}
