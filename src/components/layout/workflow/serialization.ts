/**
 * Workflow graph serialization — pure helpers shared by the canvas editor.
 *
 * Converts between the backend's step list (`steps[]` with `position` + `next`
 * connections) and ReactFlow's `{ nodes, edges }` shape, and back. Kept pure and
 * separate from the editor so the graph round-trip is easy to test and reason about.
 */

import type { WorkflowStep, FlowNode, FlowEdge, FilterCondition, FilterConditionGroup, EdgeFilters } from '@/types/workflow'
import { normalizeLegacyConfigValues } from './constants'
import { defaultConfigFor } from './moduleDefaults'

// Stable id for a freshly created node. A REAL uuid: the backend honours the
// editor's step id on create but validates it as uuid (steps.*.id) — a non-uuid
// id made every save with a new node fail ("must be a valid UUID").
export const uid = () => crypto.randomUUID()

// Build a ReactFlow edge between two node ids (our "addable" edge type). Handles
// default to 'out'/'in'; a router branch passes its own port id as sourceHandle so
// each outgoing branch stays distinct (matches the BE source_handle contract).
export const mkEdge = (
  src?: string | number | null, tgt?: string | number | null,
  sourceHandle: string = 'out', targetHandle: string = 'in',
): FlowEdge =>
  ({ id: `e_${src}_${sourceHandle}_${tgt}`, source: String(src), target: String(tgt), sourceHandle, targetHandle, type: 'addable' })

// Canvas node footprint (used for layout + when inserting new nodes).
export const NODE_W = 90
export const NODE_H = 110

// steps[] → { nodes, edges }. Prefers explicit `next` connections (keeps Router
// branches + edge filters); falls back to a linear chain for legacy workflows.
export function stepsToFlow(steps: WorkflowStep[]): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const GAP = 220
  const nodes: FlowNode[] = steps.map((s, i) => ({
    id:       String(s.id),
    type:     'module',
    position: (s.position as { x: number; y: number } | undefined) ?? { x: 80 + i * GAP, y: 180 },
    // The per-step label (seeded templates name their steps) rides on the node so a
    // save round-trips it — flowToSteps below writes it back (WFB-04).
    // Legacy stored values (sender_context Dutch keys) become the English ones the select offers.
    data:     { type: s.type, config: normalizeLegacyConfigValues(s.type, { ...s.config }), isFirst: i === 0, ...(s.label ? { label: s.label } : {}) },
    width:    NODE_W,
    height:   NODE_H,
  }))
  const hasGraph = steps.some(s => Array.isArray(s.next) && s.next.length)
  // ModuleNode only renders <Handle id="in"> / <Handle id="out"> (canvas.tsx:155/281) —
  // ReactFlow silently DROPS any edge whose sourceHandle/targetHandle doesn't match a
  // handle on the node. Seeded router branches carry 'route-1'/'route-2'/'route-3' as
  // source_handle (BE NativeWorkflowTemplates.php), which would vanish on render even
  // though both endpoint nodes exist. Normalize to the node's actual handle id here, but
  // keep the raw value on the edge's data so a future multi-handle router node can
  // restore the real port.
  const edges: FlowEdge[] = hasGraph
    ? steps.flatMap(s => (s.next ?? []).map(n => {
        const rawSource = n.source_handle ?? 'out'
        const rawTarget = n.target_handle ?? 'in'
        const hasData = n.filters || n.label || rawSource !== 'out' || rawTarget !== 'in'
        return {
          // ModuleNode has no port other than 'out'/'in', so every rendered edge
          // uses those regardless of the raw handle (preserved below in data).
          ...mkEdge(s.id, n.target, 'out', 'in'),
          // The edge ID keeps the RAW handle: two branches from one router to
          // the SAME target must never collapse into one React key (they would
          // render as a single edge and silently hide the second condition).
          id: `e_${s.id}_${rawSource}_${n.target}`,
          data: hasData
            ? {
                filters: n.filters,
                label: n.label ?? undefined,
                ...(rawSource !== 'out' ? { sourceHandleRaw: rawSource } : {}),
                ...(rawTarget !== 'in' ? { targetHandleRaw: rawTarget } : {}),
              }
            : undefined,
        }
      }))
    : steps.slice(0, -1).map((s, i) => mkEdge(s.id, steps[i + 1].id))
  // Drop dangling edges (an endpoint that isn't a node — e.g. a stale client id
  // saved in `next`): ReactFlow spams error#008 for every unresolvable edge.
  const nodeIds = new Set(nodes.map(n => n.id))
  return { nodes, edges: edges.filter(e => nodeIds.has(e.source) && nodeIds.has(e.target)) }
}

// { nodes, edges } → steps[]. Best-effort linear order for the `order` index; the
// real structure lives in each node's `next` (target + edge filters) so Router
// branches and connection filters survive save/reload.
export function flowToSteps(nodes: FlowNode[], edges: FlowEdge[]): WorkflowStep[] {
  const adj: Record<string, string> = {}
  edges.forEach(e => { if (!(e.source in adj)) adj[e.source] = e.target })
  const nodeMap: Record<string, FlowNode> = Object.fromEntries(nodes.map(n => [n.id, n]))
  const starts  = nodes.filter(n => !edges.some(e => e.target === n.id))
  const ordered: FlowNode[] = []
  let cur: FlowNode | null | undefined = starts[0] ?? nodes[0]
  while (cur && !ordered.includes(cur)) {
    ordered.push(cur)
    cur = adj[cur.id] ? nodeMap[adj[cur.id]] : null
  }
  nodes.forEach(n => { if (!ordered.includes(n)) ordered.push(n) })
  // Never persist a connection to a node that doesn't exist (keeps saved graphs clean).
  const validIds = new Set(nodes.map(n => n.id))
  return ordered.map(n => ({
    id:       n.id,
    type:     n.data.type,
    // DEFAULT-PERSIST-2: a node saved before its schema carried a default (or seeded with an empty
    // config) persists what the panel SHOWS: the schema defaults under the stored values. The engine
    // never merges schema defaults itself (Yesway 03-12: the panel showed Max. items 500, the engine
    // synced 25). Explicit values always win; only the missing keys are filled.
    config:   { ...defaultConfigFor(n.data.type ?? ''), ...n.data.config },
    ...(typeof n.data.label === 'string' && n.data.label ? { label: n.data.label } : {}),
    position: n.position,
    next:     edges.filter(e => e.source === n.id && validIds.has(e.target)).map(e => ({
      target:        e.target,
      filters:       e.data?.filters ?? null,
      label:         e.data?.label ?? null,
      // Restore the original seeded port (e.g. 'route-1') from the preserved raw
      // value when present, so a save doesn't collapse a router branch to 'out'.
      source_handle: e.data?.sourceHandleRaw ?? (e.sourceHandle as string | undefined) ?? 'out',
      target_handle: e.data?.targetHandleRaw ?? (e.targetHandle as string | undefined) ?? 'in',
    })),
  }))
}

// ── Edge filter groups (Router OR-groups) ─────────────────────────────────────
// The backend FilterEvaluator accepts a connection's `filters` in two shapes: a
// flat AND list (optionally wrapped as `{conditions, logic}` — the original
// contract) or a nested `[[…],[…]]` list where each inner array is its own
// AND-group and the groups themselves are OR'ed. These helpers translate
// between that persisted value and the editor's normalized `groups` state
// (always a list of AND-groups, even when there is only one).

// Any accepted persisted shape (or nothing yet) → normalized AND-groups. A
// flat `{conditions,logic}` object or a bare flat array become ONE group; a
// nested array-of-arrays (wrapped or not) becomes N groups; nullish/empty
// input starts as one empty group so the panel always has a group to render.
export function parseEdgeFilterGroups(raw: unknown): FilterConditionGroup[] {
  const inner = Array.isArray(raw)
    ? raw
    : (raw && typeof raw === 'object' && Array.isArray((raw as { conditions?: unknown }).conditions))
      ? (raw as { conditions: unknown[] }).conditions
      : null
  if (!inner || inner.length === 0) return [[]]
  return Array.isArray(inner[0]) ? (inner as FilterConditionGroup[]) : [inner as FilterCondition[]]
}

// Normalized groups → the value persisted on the connection. Wholly-empty
// groups are dropped first (an empty AND-group always matches in the
// evaluator, which would silently open the whole branch). F5
// (ROUTER-EDGE-FILTERS-1/D7): NO groups left → `null`, not an empty
// `{conditions:[],logic:'AND'}` object — the backend's `$filters !== []` check
// (RunWorkflowStep.php:277) reads a non-empty array as "this route is
// filtered" even when it gates nothing, so a fully-cleared filter must persist
// as nothing rather than an empty-but-truthy shape. Exactly ONE remaining
// group keeps the legacy `{conditions, logic}` shape — backward compatible
// with every saved workflow and the backend's flat-list path; ≥2 groups emit
// the raw nested shape the backend reads just as directly (FilterEvaluator::groups).
export function edgeFilterGroupsToFilters(groups: FilterConditionGroup[]): EdgeFilters | FilterConditionGroup[] | null {
  const nonEmpty = groups.filter(g => g.length > 0)
  if (nonEmpty.length === 0) return null
  if (nonEmpty.length === 1) return { conditions: nonEmpty[0], logic: 'AND' }
  return nonEmpty
}

// Total condition count across either shape — drives the edge's filter badge
// and its "has filters" highlight regardless of how many groups it holds.
export function countEdgeFilterConditions(raw: unknown): number {
  if (raw == null) return 0
  return parseEdgeFilterGroups(raw).reduce((sum, g) => sum + g.length, 0)
}
