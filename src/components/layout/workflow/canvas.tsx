/**
 * Workflow canvas pieces — how nodes and edges look/behave on the ReactFlow
 * canvas: the module node, the click-to-add edge, and the node output panel.
 * NODE_TYPES/EDGE_TYPES are the stable maps ReactFlow needs. Extracted from
 * WorkflowCanvasEditor. The per-edge filter panel lives in its own file,
 * EdgeFilterPanel.tsx, next to this one.
 */
import { useState, useContext, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { labelOrRaw } from '@/lib/labelOrRaw'
import type { MouseEvent, DragEvent } from 'react'
import { Handle, Position, BaseEdge, EdgeLabelRenderer, getStraightPath } from '@xyflow/react'
import { AlertTriangle, CheckCircle, Filter, HelpCircle, Play, Plus, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { MODULE_META } from '@/modules/index'
import { monoStyle } from '@/components/ui/typography'
import { NODE_W, NODE_H, countEdgeFilterConditions } from './serialization'
import { EdgeAddContext, EdgeDeleteContext, EdgeFilterContext, NodeRunContext, StartContext, RouterAddBranchContext } from './contexts'
import { useModuleCatalog } from './useModuleCatalog'
import OutputTree from './OutputTree'
import type { FlowNodeData, EdgeFilters } from '@/types/workflow'
import { tint } from '@/lib/tint'
import Spinner from '@/components/ui/Spinner'
import Button from '@/components/ui/Button'
import FloatingPanel from '@/components/ui/FloatingPanel'
import { useNumberFormat } from '@/lib/formatters'

// PICKER-INTERSECT: trigger-role modules (registry category 'triggers' — webhook,
// applicant_event, gateway_mail_hook) start a workflow run rather than execute as an
// engine action step, so the backend engine's action map never lists them by design —
// they stay exempt from the "not executable" marker below regardless of the catalog.
const TRIGGER_CATEGORY = 'triggers'

// ── Custom node ───────────────────────────────────────────────────────────────

const DRAG_TYPE = 'application/x-wf-start'

// Renders one workflow node: resolves its module metadata (or a neutral fallback for an unknown/legacy type), tracks live run status/progress, and marks a saved-but-no-longer-executable type honestly instead of hiding it.
function ModuleNode({ id, data, selected }: { id: string; data: FlowNodeData; selected?: boolean }) {
  const onRun   = useContext(NodeRunContext)
  const startCtx = useContext(StartContext)
  // F2 (ROUTER-EDGE-FILTERS-1/D4): only a Router node offers "+ route".
  const onAddRouterBranch = useContext(RouterAddBranchContext)
  const [busy, setBusy] = useState(false)
  const [dropOver, setDropOver] = useState(false)
  const dragRef = useRef(false)
  const { t, i18n } = useTranslation('workflows')
  // GETALLEN-1: the node's live/processed counter badge renders through the
  // house number formatter on the active locale, never a raw JS number.
  const { formatNumber } = useNumberFormat()
  const rawType = data.type as string | undefined
  const knownMeta = rawType ? MODULE_META[rawType] : undefined
  // Unknown module type → neutral fallback node, NEVER null: an unrendered node has
  // no handles, so ReactFlow drops every touching edge (the error#008 spam) and
  // the step becomes invisible/uneditable. --module-neutral (index.css) instead of
  // raw hex, so the fallback swatch stays theme-aware too.
  const meta = knownMeta
    ?? { label: rawType ?? '', Icon: HelpCircle, color: 'var(--module-neutral)', bg: tint('var(--module-neutral)', 8), category: 'other' }
  // nodeColor is TOTAL: a registry entry may omit color, and the old hex-concat
  // silently rendered "undefined40" for such a module (r8).
  const nodeColor = meta.color ?? 'var(--color-primary)'
  // The registry types Icon narrowly (size only); lucide icons also take `color`.
  const Icon = meta.Icon as unknown as LucideIcon
  // Node label — translated via the shared `modules.*` keys (§5), same mechanism
  // as ConfigPanel/ModulePicker; an unrecognised type shows a translated notice
  // instead of the raw Dutch registry fallback.
  const nodeLabel = knownMeta ? labelOrRaw(t, i18n, 'modules.' + rawType, knownMeta.label, 'workflows') : t('canvas.unknownModule')
  // PICKER-INTERSECT: a SAVED node whose type the engine cannot execute wears an
  // honest marker instead of disappearing. An EMPTY catalog (still loading, or the
  // fetch failed soft) carries no executability info — never flag on that, or every
  // node would falsely light up while offline; only a non-empty catalog is real signal.
  const { catalog } = useModuleCatalog()
  // Shape floor mirrors ModulePicker's (Opus F4): a corrupted couple-of-keys
  // response must never light a warning on every saved node.
  const catalogKnown = Object.keys(catalog).length >= 5
  const isTriggerType = meta.category === TRIGGER_CATEGORY
  const notExecutable = catalogKnown && !!rawType && !isTriggerType && !(rawType in catalog)
  // WF-R3 live per-step status → node ring + badge colour.
  const status = data.status as string | undefined
  const failed = status === 'failed'
  const done   = status === 'success'

  // NODE-PROGRESS-1 (Danny 23-07 "a little ring showing how far along it is", Make-style):
  // a circular progress arc IN the glow ring + a counter badge. Determinate when the
  // step reports {done,total} loop progress; an indeterminate spinner otherwise. The
  // arc also keeps filling after step-success while a fan-out is still delivering.
  const progress = data.progress as { done: number; total: number; items?: number } | null | undefined
  const itemsTotal = data.itemsTotal as number | null | undefined
  const frac = progress && progress.total > 0 ? Math.min(1, progress.done / progress.total) : null
  // RING-SPIN-1 (Danny 04-12 "draaien glow is gestopt"): a paged sync reports PAGE progress
  // (done/total = page/lastPage, StepProgress::reportPaged) and works for seconds between two
  // pages and after its last one, so the ring sat still while the step was still 'running'.
  // Two rules: the ring turns for as long as the step itself is live (the arc length still
  // shows how far the pages are), and a live step whose pages are all in draws the
  // indeterminate spinner again (a full circle cannot show motion). A post-success fan-out
  // arc only fills and a queued step spins muted, as before.
  const drawFrac = data.isRunning && frac != null && frac >= 1 ? null : frac
  const spinning = Boolean(data.isRunning) || drawFrac == null
  // A QUEUED step during a live run spins a muted arc too (Danny 24-07 "geen glow
  // geen cirkel" — his screenshot caught exactly the wachtrij window, which showed
  // nothing). The sub-100% arc may only persist past step-success while the run is
  // still being polled (a delivering fan-out): once the run is terminal the poll
  // stops, so a partial ring would freeze forever — then only the badge remains.
  const queued = status === 'pending' && Boolean(data.runActive)
  const arcActive = !failed && (Boolean(data.isRunning) || queued || (frac != null && frac < 1 && Boolean(data.runActive)))
  // Live counter while looping; the processed total (Make's "38") once finished.
  // SYNC-PROGRESS-1: a paged sync carries `items` (records fetched so far) — that
  // beats the page number as the live badge ("wat er binnenkomt", Danny 25-07).
  const badgeCount = arcActive
    ? (progress?.items ?? progress?.done ?? null)
    : (done ? (itemsTotal ?? progress?.items ?? progress?.total ?? null) : null)
  const ARC_R = 39
  const ARC_C = 2 * Math.PI * ARC_R

  // Manual run-this-step trigger; stopPropagation keeps the click from also selecting/dragging the node, and the busy flag drives the button's own spinner state.
  const handleRun = async (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    setBusy(true)
    await onRun?.(id, data)
    setBusy(false)
  }

  // Accept the START badge being dropped onto this node
  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes(DRAG_TYPE)) return
    e.preventDefault()
    setDropOver(true)
  }
  const handleDragLeave = () => setDropOver(false)
  // Completes the START-badge drag: dropping it onto this node makes it the workflow's start step.
  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes(DRAG_TYPE)) return
    e.preventDefault()
    setDropOver(false)
    startCtx?.setStartNodeId(id)
  }

  return (
    <div
      style={{ width: NODE_W, height: NODE_H, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, userSelect: 'none', position: 'relative' }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drop indicator ring. HUISSTIJL-1: zIndex 10/5/3/4 in this node order its OWN
          decorative siblings (drop ring, start badge, progress arc, count badge)
          within one node — internal layering, exempt from the z-ladder. */}
      {dropOver && (
        <div style={{ position: 'absolute', inset: -6, borderRadius: '50%', border: '2.5px dashed var(--color-primary)', pointerEvents: 'none', zIndex: 10 }} />
      )}
      {data.isFirst && (
        <div
          draggable
          className="nodrag"
          onMouseDown={e => e.stopPropagation()}
          onDragStart={(e) => {
            dragRef.current = true
            e.dataTransfer.setData(DRAG_TYPE, id)
            e.dataTransfer.effectAllowed = 'move'
          }}
          onDragEnd={() => { dragRef.current = false }}
          title={t('canvas.dragStart')} aria-label={t('canvas.dragStart')}
          style={{
            position: 'absolute', top: -14, left: '50%', transform: 'translateX(-50%)',
            background: 'var(--button-fill)', color: 'var(--button-ink)',
            fontSize: 9, fontWeight: 700, letterSpacing: '0.05em',
            padding: '2px 8px', borderRadius: 999, whiteSpace: 'nowrap',
            cursor: 'grab', zIndex: 5,
          }}
        >
          ▶ START
        </div>
      )}
      {!data.isFirst && (
        <Handle type="target" id="in" position={Position.Left}
          style={{ width: 10, height: 10, background: 'var(--border)', border: '2px solid var(--surface)', top: '38%' }} />
      )}
      <div style={{ position: 'relative' }}>
        {/* NODE-PROGRESS-1: the progress arc, drawn exactly on the glow ring. Determinate
            (filled fraction, smooth) with loop progress; an indeterminate spinner without. */}
        {arcActive && (
          <svg width={84} height={84} viewBox="0 0 84 84" aria-hidden
            style={{ position: 'absolute', top: -6, left: -6, pointerEvents: 'none', zIndex: 3,
                     transformOrigin: '50% 50%',
                     animation: spinning ? 'spin 1s linear infinite' : 'none' }}>
            {/* Faint full-circle track so the remaining part of the ring stays visible. */}
            {drawFrac != null && (
              <circle cx={42} cy={42} r={ARC_R} fill="none" stroke={meta.color} strokeOpacity={0.18} strokeWidth={4} />
            )}
            {/* Queued (not yet running) spins muted; a live step spins full-colour. */}
            <circle cx={42} cy={42} r={ARC_R} fill="none" stroke={meta.color} strokeWidth={4}
              strokeOpacity={queued && drawFrac == null ? 0.4 : 1}
              strokeLinecap="round" strokeDasharray={ARC_C}
              strokeDashoffset={drawFrac == null ? ARC_C * 0.75 : ARC_C * (1 - drawFrac)}
              transform="rotate(-90 42 42)"
              style={{ transition: drawFrac != null ? 'stroke-dashoffset 0.4s ease' : 'none' }} />
          </svg>
        )}
        {/* NODE-PROGRESS-1: Make-style counter badge — live count while looping, the
            processed total after success. BOTTOM-LEFT (Danny 24-07 ×2 "getal niet
            leesbaar"): the wide START pill overhangs BOTH top corners of the 72px
            circle and the run button owns bottom-right — bottom-left is the only
            corner that is free on every node. */}
        {/* A counter badge must never render "0" (§16 CANON-CHECKLIST) — gate on
            truthiness, not a null-check, so a zero-progress step shows no badge. */}
        {!!badgeCount && (
          // Soft-tint chip (§4) instead of a solid meta.color fill with hardcoded white text:
          // the module palette varies from dark (module-teal-strong) to pale (module-mauve,
          // module-periwinkle), so a fixed white foreground fails contrast on the lighter
          // swatches. meta.color-on-meta.bg is the same safe pairing already used for the
          // node's own icon (below), so it stays readable for every module colour.
          <span style={{ position: 'absolute', bottom: -6, left: -9, zIndex: 4,
                         minWidth: 16, padding: '2px 6px', borderRadius: 999,
                         display: 'flex', alignItems: 'center', justifyContent: 'center',
                         background: meta.bg, color: meta.color, fontSize: 10, fontWeight: 700,
                         ...monoStyle, lineHeight: '14px',
                         border: '2px solid var(--surface)', whiteSpace: 'nowrap' }}>
            {formatNumber(badgeCount)}
          </span>
        )}
        <div style={{
          width: 72, height: 72, borderRadius: '50%',
          background: meta.bg,
          // nodeColor is TOTAL: meta.color is optional, and the old hex-concat
          // silently rendered "undefined40" for a module without a colour (r8).
          border: failed ? '3px solid var(--color-danger)' : done ? '3px solid var(--color-success)'
            : data.isRunning ? `3px solid ${nodeColor}` : selected ? `3px solid ${nodeColor}` : `2px solid ${tint(nodeColor, 25)}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          // HUISSTIJL-1: failed/done/running/selected are semantic STATUS rings (none of
          // card/float/modal), kept as-is; only the true resting state maps to shadow-card.
          boxShadow: failed ? '0 0 0 4px var(--color-danger-bg)' : done ? '0 0 0 4px var(--color-success-bg)'
            : data.isRunning
            ? `0 0 0 6px ${tint(nodeColor, 19)}, 0 0 20px ${tint(nodeColor, 31)}`
            : selected ? `0 0 0 4px ${tint(nodeColor, 13)}` : 'var(--shadow-card)',
          transition: 'border 0.2s, box-shadow 0.2s',
          cursor: 'pointer', flexShrink: 0,
          animation: data.isRunning ? 'nodePulse 1s ease-in-out infinite' : 'none',
        }}>
          <Icon size={26} color={meta.color} />
        </div>
        {/* Run knop rechtsonder op de cirkel */}
        <button
          onClick={handleRun}
          disabled={busy}
          title={t('canvas.runModule')} aria-label={t('canvas.runModule')}
          // eslint-disable-next-line huisstijlLegacy/no-restricted-syntax -- 22px circular canvas-node run control riding the node's own colour; Button's square sm would not fit the node corner
          style={{
            position: 'absolute', bottom: -2, right: -2,
            width: 22, height: 22, borderRadius: '50%',
            background: busy ? 'var(--border)' : 'var(--surface)',
            border: `1.5px solid ${meta.color}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', color: meta.color,
            // HUISSTIJL-1: tiny circular icon-button shadow, none of card/float/modal — kept.
            // eslint-disable-next-line huisstijlLegacy/no-restricted-syntax -- status-ring-class micro shadow on a 22px canvas control
            boxShadow: '0 1px 4px rgba(0,0,0,0.15)',
          }}
        >
          {busy ? <Spinner size={10} /> : <Play size={10} />}
        </button>
        {/* Status badge — live run (success/failed) or a stored test-run output.
            Suppressed while the counter badge occupies the same corner (verify
            finding): the green ring already encodes success; failed always shows
            here since the counter never renders on a failed step.
            RUN-INSPECTOR-1b: when the run gave this node a real step id, the badge
            becomes a real button that opens the per-step inspector — never a bare
            onClick on a non-button div. */}
        {/* VERIFIER FIX: a finished node that also carries a count badge (e.g. an
            entity fetch with items_total) must still show the inspector affordance —
            only suppress the status badge render itself, never the onInspect button. */}
        {(badgeCount == null || !!data.onInspect) && (done || failed || !!data.output) && (
          data.onInspect ? (
            // Button's danger/success variants already carry the right fixed-fill +
            // on-fill ink pair, iconOnly zeroes the padding and `round` (#267) gives the circle
            // and the surface ring, so the style carries POSITION only. The atom keeps its own
            // sm size (MAATWET: a <Button> never carries a height in its style).
            <Button
              variant={failed ? 'danger' : 'success'} size="sm" iconOnly round
              onClick={(e) => { e.stopPropagation(); (data.onInspect as () => void)() }}
              title={t('inspector.open')} aria-label={t('inspector.open')}
              style={{ position: 'absolute', top: -10, right: -10 }}>
              {failed ? <X size={12} /> : <CheckCircle size={12} />}
            </Button>
          ) : (
            <div style={{
              position: 'absolute', top: -4, right: -4,
              width: 16, height: 16, borderRadius: '50%',
              background: failed ? 'var(--color-danger)' : 'var(--color-success)', border: '2px solid var(--surface)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              {failed ? <X size={9} color="var(--color-on-danger)" /> : <CheckCircle size={9} color="var(--color-on-success)" />}
            </div>
          )
        )}
        {/* PICKER-INTERSECT: "not executable" marker — TOP-LEFT. The status badge above
            already owns top-right (done/failed/output) and the counter badge owns
            bottom-left, so top-left is the one corner nothing else on this node claims.
            The node itself keeps rendering fully either way (never hide saved work). */}
        {notExecutable && (
          <div
            title={t('canvas.notExecutable')} aria-label={t('canvas.notExecutable')} role="img"
            style={{
              // z above the START pill (zIndex 5): with a two-line label the two
              // overlap a few px on the first node, and the WARNING must win.
              position: 'absolute', top: -4, left: -4, zIndex: 6,
              width: 16, height: 16, borderRadius: '50%',
              background: 'var(--color-warning-bg)', border: '2px solid var(--surface)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
            <AlertTriangle size={9} color="var(--color-warning)" />
          </div>
        )}
      </div>
      <div style={{ textAlign: 'center', width: NODE_W }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text)', lineHeight: 1.3 }}>{nodeLabel}</div>
        {!!data.output && (
          <div style={{ fontSize: 9, color: 'var(--color-success-text)', marginTop: 1 }}>
            {Array.isArray(data.output) ? t('canvas.records', { n: data.output.length }) : t('canvas.response')}
          </div>
        )}
      </div>
      <Handle type="source" id="out" position={Position.Right}
        style={{ width: 10, height: 10, background: 'var(--border)', border: '2px solid var(--surface)', top: '38%' }} />
      {/* F2 (ROUTER-EDGE-FILTERS-1/D4): the Router's "+ route" affordance — the only
          discoverable way to add a second branch (before this, the only path was a
          three-step delete-then-reconnect workaround). Opens the picker in "new
          branch" mode (RouterAddBranchContext), never through onConnect. */}
      {rawType === 'router' && (
        // Position only (layout) — identity (fill/border/typography) stays Button's own.
        <div className="nodrag" style={{ position: 'absolute', right: -34, top: '38%', transform: 'translateY(-50%)' }}>
          <Button
            variant="ghost" size="sm" iconOnly
            aria-label={t('editor.router.addRoute')} title={t('editor.router.addRoute')}
            onClick={e => { e.stopPropagation(); onAddRouterBranch?.(id) }}
          >
            <Plus size={13} />
          </Button>
        </div>
      )}
    </div>
  )
}

// ── Node output viewer ────────────────────────────────────────────────────────
// Renders a test-run/live-run output as an expandable field tree (OutputTree)
// instead of a raw JSON blob — same viewer the ConfigPanel "Uitvoering" tab uses,
// so a module's output looks identical everywhere it's inspected.

export function OutputPanel({ output, onClose }: { output?: unknown; onClose: () => void }) {
  const { t } = useTranslation('workflows')
  const titleText = `${t('canvas.outputTitle')} — ${Array.isArray(output) ? t('canvas.records', { n: output.length }) : t('canvas.response')}`

  // POPUP-AUDIT-1: migrated onto the shared FloatingPanel (drag/resize/remember-size)
  // instead of a hand-rolled fixed-centred dialog. Read-only viewer, so a backdrop
  // click closing it as before is unchanged (default closeOnBackdrop).
  return (
    <FloatingPanel open onClose={onClose} ariaLabel={titleText} title={titleText}
      width={680} persistKey="workflow-output-panel" resizable bodyStyle={{ padding: 16 }}>
      <OutputTree data={output} />
    </FloatingPanel>
  )
}

// ── Custom edge ───────────────────────────────────────────────────────────────

function AddableEdge({ id, sourceX, sourceY, targetX, targetY, selected, data }: {
  id: string; sourceX: number; sourceY: number; targetX: number; targetY: number
  selected?: boolean; data?: { filters?: EdgeFilters; label?: string }
}) {
  const onAdd    = useContext(EdgeAddContext)
  const onDelete = useContext(EdgeDeleteContext)
  const onFilter = useContext(EdgeFilterContext)
  const { t }    = useTranslation('workflows')
  const [path]   = getStraightPath({ sourceX, sourceY, targetX, targetY })
  const midX = (sourceX + targetX) / 2
  const midY = (sourceY + targetY) / 2
  // Counts conditions across BOTH persisted shapes: the legacy flat
  // `{conditions,logic}` object and the newer nested OR-group array.
  const filterCount = countEdgeFilterConditions(data?.filters)
  const hasFilters = filterCount > 0
  const stroke = hasFilters ? 'var(--color-violet)' : (selected ? 'var(--color-primary)' : 'var(--border)')
  return (
    <>
      <BaseEdge id={id} path={path} style={{ stroke, strokeWidth: hasFilters ? 2.5 : 2, strokeDasharray: hasFilters ? '6 3' : undefined }} />
      <EdgeLabelRenderer>
        <div style={{
          position: 'absolute',
          transform: `translate(-50%, -50%) translate(${midX}px,${midY}px)`,
          pointerEvents: 'all',
          display: 'flex', gap: 4, alignItems: 'center',
        }}>
          {/* Route name (Router branch) */}
          {data?.label && (
            <div style={{ fontSize: 9, background: 'var(--color-primary-bg)', color: 'var(--color-primary-text)', borderRadius: 999, padding: '1px 6px', fontWeight: 700, maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {data.label}
            </div>
          )}
          {hasFilters && (
            // Soft-tint chip (§4), matching the filter toggle button below — a solid
            // var(--color-violet) fill with hardcoded white text is unreviewed against
            // theme/brand changes even though violet itself is fixed.
            <div style={{ fontSize: 9, background: 'var(--color-violet-bg)', color: 'var(--color-violet)', borderRadius: 999, padding: '1px 6px', fontWeight: 700 }}>
              {t('canvas.filterCount', { count: filterCount })}
            </div>
          )}
          {/* HUISSTIJL-1: these three tiny 22px circular edge-action buttons
              (add/filter/delete) are canvas chrome riding the edge midpoint —
              Button's square sm would not fit; their micro shadow is the
              status-ring class, none of card/float/modal. Block form: the style
              attributes span the tags. */}
          {/* eslint-disable huisstijlLegacy/no-restricted-syntax */}
          <button onClick={() => onAdd && onAdd(id)} title={t('editor.addModule')} aria-label={t('editor.addModule')}
            style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--surface)', border: '1.5px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--text-muted)', boxShadow: '0 1px 4px rgba(0,0,0,0.1)' }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--color-primary)'; e.currentTarget.style.color = 'var(--color-primary)' }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.color = 'var(--text-muted)' }}>
            <Plus size={11} />
          </button>
          <button onClick={() => onFilter && onFilter(id)} title={t('canvas.filterTitle')} aria-label={t('canvas.filterTitle')}
            style={{ width: 22, height: 22, borderRadius: '50%', background: hasFilters ? 'var(--color-violet-bg)' : 'var(--surface)', border: `1.5px solid ${hasFilters ? 'var(--color-violet)' : 'var(--border)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: hasFilters ? 'var(--color-violet)' : 'var(--text-muted)', boxShadow: '0 1px 4px rgba(0,0,0,0.1)' }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--color-violet)'; e.currentTarget.style.color = 'var(--color-violet)' }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = hasFilters ? 'var(--color-violet)' : 'var(--border)'; e.currentTarget.style.color = hasFilters ? 'var(--color-violet)' : 'var(--text-muted)' }}>
            <Filter size={11} />
          </button>
          <button onClick={() => onDelete && onDelete(id)} title={t('canvas.deleteEdge')} aria-label={t('canvas.deleteEdge')}
            style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--surface)', border: '1.5px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--text-muted)', boxShadow: '0 1px 4px rgba(0,0,0,0.1)' }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--color-danger)'; e.currentTarget.style.color = 'var(--color-danger)' }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.color = 'var(--text-muted)' }}>
            <X size={11} />
          </button>
          {/* eslint-enable huisstijlLegacy/no-restricted-syntax */}
        </div>
      </EdgeLabelRenderer>
    </>
  )
}

// nodeTypes/edgeTypes must be stable (module-level) to prevent React Flow remounts
/* eslint-disable react-refresh/only-export-components -- ReactFlow REQUIRES stable module-level type maps beside the node/edge components; HMR-nicety only */
export const NODE_TYPES = { module: ModuleNode }
export const EDGE_TYPES = { addable: AddableEdge }
