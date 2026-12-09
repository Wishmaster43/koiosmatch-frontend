/**
 * TasksPage — the tasks list (§3A blueprint page): a thin outer wrapper scopes
 * the task lookups (statuses/types/priorities) to this screen, TasksPageInner
 * composes the filters/data hooks and renders the insights row + table/board +
 * drawer.
 */
import { useState, useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Archive, Plus, Trash2 } from 'lucide-react'
import ViewModeToggle from '@/components/ui/ViewModeToggle'
import { tableBoardViewOptions } from '@/components/ui/listViewOptions'
import { useUsers } from '@/lib/queries'
import { useRightPanel } from '@/context/RightPanelContext'
import { TaskLookupsProvider, useTaskLookups } from '@/context/TaskLookupsContext'
import { useAuth } from '@/context/AuthContext'
import { usePublishSelection } from '@/context/SelectionContext'
import InsightsRow from '@/components/insights/InsightsRow'
import ListToolbarCore from '@/components/ui/ListToolbarCore'
import QuickViewToggle from '@/components/ui/QuickViewToggle'
import ViewSwitch from '@/components/ui/ViewSwitch'
import TasksTable from './TasksTable'
import TasksBulkBar from './TasksBulkBar'
import PaginationBar from '@/components/ui/PaginationBar'
import TasksBoard from './TasksBoard'
import type { BoardColumn } from './TasksBoard'
import TaskDrawer from './TaskDrawer'
import AddTaskModal from './AddTaskModal'
import { mapTask } from './data/mapTask'
import { useOpenFromIntent } from '@/context/NavigationContext'
import { useDrawerUrl } from '@/hooks/useDrawerUrl'
import { usePageMemory } from '@/lib/usePageMemory'
import { useListPageSize } from '@/hooks/useListPageSize'
import { useTaskFilters } from './hooks/useTaskFilters'
import { useTasksData, TASKS_MAX_PER_PAGE, invalidateTasksStats } from './hooks/useTasksData'
import { useTaskOptions } from './hooks/useTaskOptions'
import { useTaskDrawerActions } from './hooks/useTaskDrawerActions'
import { useTaskBulkActions } from './hooks/useTaskBulkActions'
import { buildTaskFilterGroups } from './data/taskFilterGroups'
import { buildTaskInsights } from './data/taskInsights'
import type { Task, ApiTask } from '@/types/task'
import type { Id } from '@/types/common'
import { usePageSlice } from '@/hooks/usePageSlice'
import { TOOLBAR_ROW_STYLE } from '@/components/ui/toolbarRow'
import { makeArrayToggle } from '@/lib/selectionSet'

interface UserLike { id: Id; name: string; avatar_color?: string | null }

// Right-panel multi-toggle for a filter dimension.
const tog = makeArrayToggle

// Page wrapper: scopes the task lookups (statuses/types/priorities) to this screen.
export default function TasksPage({ intent }: { intent?: unknown } = {}) {
  return (
    <TaskLookupsProvider>
      <TasksPageInner intent={intent} />
    </TaskLookupsProvider>
  )
}

// Inner page: everything but the lookups provider — filters/paging/selection state (mostly delegated to hooks, §0.3), seeded from a navigation intent, composing the insights/table/board + drawer.
function TasksPageInner({ intent }: { intent?: unknown }) {
  const auth = useAuth()
  // Bulk archive (soft-delete, reversible → update-class gating; the backend re-checks).
  const canUpdateTasks = (auth as unknown as { hasPermission?: (p: string) => boolean })?.hasPermission?.('tasks.update') ?? false
  // TRASH-OVERAL-2: mark-for-erasure is delete-class — its own permission (§7).
  const canMarkDeletion = (auth as unknown as { hasPermission?: (p: string) => boolean })?.hasPermission?.('tasks.delete') ?? false
  // RIGHTS-GATE-OPENERS-1: mirrors tasks.create permission (backend: tasks-outreach.php:67 POST /tasks).
  const canCreateTask = (auth as unknown as { hasPermission?: (p: string) => boolean })?.hasPermission?.('tasks.create') ?? false
  const { data: users = [] } = useUsers() as { data?: UserLike[] }
  const { t, i18n } = useTranslation(['tasks', 'common'])
  // Scroll container for row virtualization (F-11): DataTable virtualizes against it.
  const tableScrollRef = useRef<HTMLDivElement>(null)
  const { registerFilters, unregisterFilters } = useRightPanel()
  // Statuses (= board columns), types and priorities come from the tenant lookup.
  const { statuses, types, priorities, statusMeta, typeMeta, priorityMeta, doneStatusValues } = useTaskLookups()

  const [view,     setView]     = usePageMemory('tasks.view', 'table')   // 'table' | 'board'
  const [page,     setPage]     = usePageMemory('tasks.page', 1)
  // Shared page-size hook (§ audit 2026-08-05): seeds from user.default_per_page,
  // clamps to TaskQuery's real per_page ceiling (200) and stays sticky across the
  // shell's unmount-on-navigate — mirrors every other list page.
  const { pageSize, setPageSize, options: pageSizeOptions } = useListPageSize('tasks', TASKS_MAX_PER_PAGE)
  const [addOpen,  setAddOpen]  = useState(false)
  // Bulk-selection (checkboxes) — id-set, cleared on filter/page change.
  const [selectedIds, setSelectedIds] = useState<Set<Id>>(() => new Set())
  // KOIOS-SELECTIE-CONTEXT-1: mirror the selection into Koios AI's context chip.
  usePublishSelection('tasks', selectedIds)
  // ALL filter state + the row predicate live in one hook (§0.3 size split).
  const {
    showArchived, setShowArchived, showTrash, setShowTrash, query, setQuery, refQuery, searchQuery,
    selectedStatus, setSelectedStatus, selectedPriority, setSelectedPriority,
    selectedType, setSelectedType, selectedAssignee, setSelectedAssignee,
    selectedTeam, setSelectedTeam, selectedLinkType, setSelectedLinkType,
    dueRange, setDueRange,
    kpiFilter, setKpiFilter,
    anyFilterActive, clearAllFilters, searchEpoch, matchesFilters,
  } = useTaskFilters()

  // Seed filters from a navigation intent (dashboard KPI/chart click).
  useEffect(() => {
    if (!intent) return
    const i = intent as { kpi?: string; status?: string; priority?: string; type?: string; assignee?: string }
    if (i.kpi)      setKpiFilter(i.kpi)
    if (i.status)   setSelectedStatus([i.status])
    if (i.priority) setSelectedPriority([i.priority])
    if (i.type)     setSelectedType([i.type])
    if (i.assignee) setSelectedAssignee([i.assignee])
  }, [intent, setKpiFilter, setSelectedAssignee, setSelectedPriority, setSelectedStatus, setSelectedType])

  // Board columns = the status lookup, normalised to { key, label, color }.
  const columns = useMemo<BoardColumn[]>(() => statuses.map(s => ({ key: s.value, label: s.label, color: s.color })), [statuses])

  // Data layer: load + decorate tasks/archived tasks (§0.3 split → hook).
  // NUMMER-1: `refQuery` (T-00042) turns the header search into an exact server-side
  // `?ref=` lookup; J013-SEARCH-1 (J4): any other text is the server's `?q=` search.
  // TRASH-OVERAL-2: the trash view rides the SAME ?archived=1 fetch as the
  // archived view — the lifecycle filter below splits the soft-deleted set.
  const { tasks, setTasks, archivedTasks, setArchivedTasks, loading, error, all, decorate } = useTasksData({
    showArchived: showArchived || showTrash, refQuery, searchQuery, statuses, priorities, types, statusMeta, priorityMeta, typeMeta, doneStatusValues,
  })

  // Donut/filter/KPI derivations from the decorated list (§0.3 split → hook).
  const { statusData, priorityData, typeData, assigneeOptions, assigneeData, teamOptions, linkTypeOptions, overdue, dueToday, openCount, completedCount, unassigned } =
    useTaskOptions({ all, statuses, priorities, types })

  // Register the right-panel filters (status/priority/type/assignee/team/linked
  // entity/deadline/archived) — pure builder (§0.3 split).
  const filterGroups = useMemo(() => buildTaskFilterGroups({
    t, i18n, tog,
    selectedStatus, setSelectedStatus, selectedPriority, setSelectedPriority,
    selectedType, setSelectedType, selectedAssignee, setSelectedAssignee,
    selectedTeam, setSelectedTeam, selectedLinkType, setSelectedLinkType,
    dueRange, setDueRange, showArchived, setShowArchived,
    statusData, priorityData, typeData, assigneeOptions, teamOptions, linkTypeOptions,
  }), [t, i18n, selectedStatus, setSelectedStatus, selectedPriority, setSelectedPriority, selectedType, setSelectedType,
       selectedAssignee, setSelectedAssignee, selectedTeam, setSelectedTeam, selectedLinkType, setSelectedLinkType,
       dueRange, setDueRange, showArchived, setShowArchived,
       statusData, priorityData, typeData, assigneeOptions, teamOptions, linkTypeOptions])

  // Publishes the assembled filter groups to the shared right panel, and unregisters them on unmount/change so a stale filter set doesn't linger after leaving this page.
  useEffect(() => {
    registerFilters('tasks-page', filterGroups)
    return () => unregisterFilters('tasks-page')
  }, [filterGroups, registerFilters, unregisterFilters])

  // Reset to the first page + clear the selection whenever a filter/KPI tile changes.
  useEffect(() => { setPage(1); setSelectedIds(new Set()) }, [selectedStatus, selectedPriority, selectedType, selectedAssignee, selectedTeam, selectedLinkType, dueRange, kpiFilter, showArchived, showTrash, query, setPage])

  // The visible rows: the hook predicate (panel filters + search + KPI tile) +
  // the lifecycle view split (TRASH-OVERAL-2, mirrors candidates): trash =
  // pending_erase, archived = archived only (so pending rows never double-show).
  const filteredAll = useMemo(() => all.filter(matchesFilters).filter(x =>
    showTrash ? x.lifecycle === 'pending_erase'
    : showArchived ? x.lifecycle === 'archived'
    : true,
  ), [all, matchesFilters, showArchived, showTrash])

  const { totalRows, lastPage, filtered } = usePageSlice(filteredAll, page, pageSize)

  // Drawer open/close + single-record mutations (§0.3 split → hook).
  const {
    selected, setSelected, expanded, setExpanded,
    closeDrawer, selectTask, handleUpdate, handleMove, handleAddLink, handleRemoveLink, restoreTask, restoring, bumpSubtaskTotal, refreshSubtaskProgress,
  } = useTaskDrawerActions({ setTasks, archivedTasks, setArchivedTasks, decorate, t })

  // Open a task drawer when arriving via a cross-entity link ({ open: id }, candidate → task).
  useOpenFromIntent(intent, (id) => selectTask({ id } as Task))

  // Mirror the open drawer in the URL (?open=<id>): browser back/forward walks
  // through it and a copied link reopens the same task (NAV-BACK-1; supersedes
  // the old memory-only remember).
  useDrawerUrl({ selectedId: selected?.id, openById: (id) => selectTask({ id } as Task), close: closeDrawer, intent })

  // A new task created in the modal — prepend it to the list.
  const handleCreated = (raw: unknown) => { setTasks(prev => [mapTask(raw as ApiTask), ...prev]); setAddOpen(false); invalidateTasksStats() }

  // TRASH-OVERAL-2: local reconcile after mark/unmark (no refetch). A row marked
  // from the ACTIVE view simply leaves that list (it is soft-deleted now — the
  // archived/trash fetch pulls it fresh when one of those views opens); one marked
  // from the archived view keeps its slot with the new lifecycle stamps.
  const onTaskMarked = (id: Id) => {
    const stamp = { archived: true, lifecycle: 'pending_erase', pendingEraseAt: new Date().toISOString() }
    setTasks(prev => prev.filter(x => x.id !== id))
    setArchivedTasks(prev => prev.map(x => x.id === id ? { ...x, ...stamp } : x))
    setSelected(prev => (prev && prev.id === id ? { ...prev, ...stamp } : prev))
    invalidateTasksStats()
  }
  // Un-marking from the archived/trash view puts a row back to plain 'archived' locally, mirroring onTaskMarked's local reconcile above without a refetch.
  const onTaskUnmarked = (id: Id) => {
    const stamp = { lifecycle: 'archived', pendingEraseAt: null }
    setArchivedTasks(prev => prev.map(x => x.id === id ? { ...x, ...stamp } : x))
    setSelected(prev => (prev && prev.id === id ? { ...prev, ...stamp } : prev))
    invalidateTasksStats()
  }

  // Bulk selection + mutations (§0.3 split → hook).
  const { clearSelection, toggleRow, toggleAll, bulkSetStatus, bulkSetPriority, bulkSetAssignee, bulkArchive } =
    useTaskBulkActions({ tasks, setTasks, setSelected, selected, closeDrawer, selectedIds, setSelectedIds, decorate, users, t })

  // ── Insights strip: 3 donuts (filterable) + 4 KPI cards, equal footprint — pure builder (§0.3 split) ──
  const toggleKpi = (k: string) => setKpiFilter(p => p === k ? null : k)
  const { donuts: insightDonuts, kpis: insightKpis } = buildTaskInsights({
    t, statusData, priorityData, typeData, assigneeData,
    selectedStatus, setSelectedStatus, selectedPriority, setSelectedPriority, selectedType, setSelectedType,
    selectedAssignee, setSelectedAssignee,
    kpiFilter, toggleKpi, openCount, overdue, dueToday, completedCount, unassigned,
  })

  return (
    <div style={{ display: 'flex', height: '100%', background: 'var(--bg)', overflow: 'hidden' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>

        {/* Insights strip (donuts + KPIs) */}
        <InsightsRow donuts={insightDonuts} kpis={insightKpis} clearTitle={t('insights.clearFilter')} />

        {/* Toolbar — add on the LEFT, archived toggle + view toggle on the RIGHT (mirror Opportunities) */}
        <div style={{ ...TOOLBAR_ROW_STYLE, flexShrink: 0 }}>
          {/* BTN_H (§4/§9): one explicit height for every text/action button, everywhere. */}
          <ListToolbarCore canCreate={canCreateTask} onAdd={() => setAddOpen(true)} addContent={<><Plus size={15} /> {t('add')}</>}
            searchEpoch={searchEpoch} onSearch={setQuery} searchPlaceholder={t('page.searchPlaceholder')} searchWidth={280}
            anyFilterActive={anyFilterActive} onClearFilters={clearAllFilters} />
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
            {/* Archived ⇄ trash are mutually exclusive views (mirrors candidates). */}
            <QuickViewToggle active={showArchived} onToggle={() => { setShowArchived(v => !v); setShowTrash(false) }}
              label={t('view.archived')} color="var(--color-archive)" icon={Archive} />
            <QuickViewToggle active={showTrash} onToggle={() => { setShowTrash(v => !v); setShowArchived(false) }}
              label={t('common:trash.view')} color="var(--color-trash)" icon={Trash2} />
            {/* Table/board switcher — shared soft-tint component (§4), never a solid fill. */}
            <ViewModeToggle value={view} onChange={setView} options={tableBoardViewOptions(t)} />
          </div>
        </div>

        {/* Table ⇄ board — ViewSwitch keeps both mounted (display toggle, not
            unmount) so the table's virtualizer never remeasures 0 on returning
            from the board (§ViewSwitch, mirrors candidates/customers). */}
        <ViewSwitch active={view} views={[
          {
            id: 'table',
            render: () => (
              <>
                {/* Bulk action bar — shown above the table when ≥1 row is selected. */}
                {selectedIds.size > 0 && (
                  <div style={{ padding: '8px 24px', background: 'var(--bg)', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
                    {/* canEdit reuses the same tasks.update right the BE checks for a PATCH */}
                    <TasksBulkBar count={selectedIds.size} onClear={clearSelection}
                      onSetStatus={bulkSetStatus} onSetPriority={bulkSetPriority} onSetAssignee={bulkSetAssignee}
                      onArchive={bulkArchive} canArchive={canUpdateTasks}
                      canEdit={canUpdateTasks}
                      statuses={statuses} priorities={priorities} users={users} />
                  </div>
                )}
                <div ref={tableScrollRef} style={{ flex: 1, overflow: 'auto', padding: '0 24px 16px' }}>
                  <TasksTable rows={filtered} loading={loading} error={error}
                    selectedId={selected?.id} onSelect={selectTask} stickyHeader scrollParentRef={tableScrollRef}
                    selectable selectedIds={selectedIds} onToggleRow={toggleRow} onToggleAll={toggleAll} />
                </div>
                <PaginationBar page={page} totalPages={lastPage} totalRows={totalRows}
                  pageSize={pageSize} onPageChange={p => { setPage(p); setSelectedIds(new Set()) }}
                  pageSizeOptions={pageSizeOptions}
                  onPageSizeChange={n => { setPageSize(n); setPage(1) }} />
              </>
            ),
          },
          {
            id: 'board',
            render: () => (
              <TasksBoard rows={filtered} columns={columns} onMove={handleMove}
                selectedId={selected?.id} onSelect={selectTask} />
            ),
          },
        ]} />
      </div>

      {/* Detail drawer */}
      <TaskDrawer
        key={selected?.id ?? 'none'}
        task={selected}
        onClose={closeDrawer}
        expanded={expanded}
        onToggleExpand={() => setExpanded(v => !v)}
        onUpdate={handleUpdate}
        onAddLink={handleAddLink}
        onRemoveLink={handleRemoveLink}
        onSubtaskCreated={bumpSubtaskTotal}
        onSubtasksChanged={refreshSubtaskProgress}
        // Restore is update-class (reversible, BE gates tasks.update) — same signal as archive.
        onRestore={canUpdateTasks ? restoreTask : undefined}
        // ONIX N-007: disables the restore button while its own request runs.
        restoring={restoring}
        // TRASH-OVERAL-2: shared trash section (mark = tasks.delete, unmark =
        // tasks.update; backend re-checks, §7) — reconciled locally above.
        trash={{
          canMark: canMarkDeletion,
          canUnmark: canUpdateTasks,
          users: users.map(u => ({ value: String(u.id), label: u.name })),
          onMarked: onTaskMarked,
          onUnmarked: onTaskUnmarked,
        }}
      />

      {/* Add-activity modal */}
      {addOpen && <AddTaskModal onClose={() => setAddOpen(false)} onCreated={handleCreated} />}
    </div>
  )
}
