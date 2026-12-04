/**
 * DrillDownDrawer — generic slide-in panel that lists the records behind a
 * chart/KPI data point (searchable). Reused by several reports.
 * StatusBadge below = the colored status pill.
 */
import { X, Search, Phone, Mail, Calendar, Briefcase, Clock, CalendarCheck, Maximize2, Minimize2, ArrowRight } from 'lucide-react'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDateFormat } from '@/lib/datetime'
import DrillTabs from '@/components/ui/DrillTabs'
import Button from '@/components/ui/Button'
import { PageTitle } from '@/components/ui/typography'
import { navigateToPage } from '@/lib/navigate'
import type { ReportCandidate } from '@/types/reports'
import DrawerPanelShell from '@/components/drawer/DrawerPanelShell'
import StatusBadge from './RecordStatusBadge'




// One icon+label+value line; renders nothing at all when the value is empty, so a drilldown card never shows a dangling label with no data.
function InfoRow({ icon: Icon, label, value, highlight }: { icon: LucideIcon; label: ReactNode; value?: ReactNode; highlight?: boolean }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className="flex items-center gap-1.5">
      <Icon size={11} color={highlight ? 'var(--color-warning)' : 'var(--border)'} style={{ flexShrink: 0 }} />
      <span className="text-xs truncate">
        <span style={{ color: 'var(--text-muted)' }}>{label}: </span>
        <span style={{ color: highlight ? 'var(--color-warning-text)' : 'var(--text-muted)', fontWeight: highlight ? 500 : 400 }}>
          {value}
        </span>
      </span>
    </div>
  )
}

// One drill bucket: its rows, and optionally the server-side population they were cut from (SM-STATS-3).
export interface DrillDownTab { key: string; label: ReactNode; candidates: ReportCandidate[]; title?: string; total?: number }

// A right-hand drawer listing the candidates behind one report drilldown, optionally split into tabs, with a search box and a two-column-friendly width.
// `total` (per drawer or per tab) is the server-side population behind a tile; when the row list is a capped page the header says "N of M shown"
// instead of presenting the page as the whole population (card-drill invariant: tile and drill name the same population).
export default function DrillDownDrawer({ title, subtitle, candidates = [], onClose, tabs, initialTab, total }: { title?: ReactNode; subtitle?: ReactNode; candidates?: ReportCandidate[]; onClose: () => void; tabs?: DrillDownTab[]; initialTab?: string; total?: number }) {
  const panelRef = useFocusTrap<HTMLDivElement>(onClose)
  const { t } = useTranslation('reports')
  // DATUM-1: every user-visible date renders DD-MM-YYYY via the house formatter —
  // the old local toLocaleDateString helper leaked "5 sep 2026"-style output.
  // `|| null` keeps InfoRow's hide-empty-row contract (formatDate returns '' on empty).
  const { formatDate } = useDateFormat()
  const fmt = (d: string | null | undefined) => (d ? formatDate(d) || null : null)
  const [search, setSearch] = useState('')
  // Widen the panel to a two-column-friendly size (same affordance as the candidate drawer).
  const [expanded, setExpanded] = useState(false)
  // Optional bucket switcher (the shared DrillTabs standard) — e.g. the dashboard's
  // Gewerkt/Ingepland/Nooit gewerkt/Idle. Falls back to the flat `candidates` list.
  const [activeTab, setActiveTab] = useState(initialTab ?? tabs?.[0]?.key)
  const currentTab = tabs?.find(tb => tb.key === activeTab)
  const shown = currentTab?.candidates ?? candidates
  // The population the tile counted; only named when it is larger than the rows this drawer holds.
  const population = currentTab ? currentTab.total : total
  const capped = typeof population === 'number' && population > shown.length

  const filtered = shown.filter(c => {
    if (!search) return true
    const q = search.toLowerCase()
    return (
      `${c.firstname} ${c.lastname}`.toLowerCase().includes(q) ||
      (c.position || '').toLowerCase().includes(q) ||
      (c.mobile   || '').includes(q)               ||
      (c.email    || '').toLowerCase().includes(q)
    )
  })

  return (
    <DrawerPanelShell panelRef={panelRef} onClose={onClose}
      ariaLabel={typeof title === 'string' ? title : undefined}
      className="fixed top-0 bottom-0 right-0 flex flex-col bg-(--surface)"
      style={{ width: expanded ? 900 : 560, zIndex: 'var(--z-drawer)', transition: 'width 0.2s ease', boxShadow: 'var(--shadow-drawer)' }}>

        {/* Header */}
        <div className="flex items-start justify-between shrink-0"
          style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
          <div>
            <PageTitle>{currentTab?.label ?? title}</PageTitle>
            <div className="text-sm text-(--text-muted) mt-0.5">
              {capped ? t('drilldown.shownOf', { shown: shown.length, total: population }) : t('drilldown.candidatesCount', { count: shown.length })}
              {subtitle && <span className="ml-1 text-(--text-muted)">· {subtitle}</span>}
            </div>
          </div>
          {/* Expand/collapse + close — mirrors the candidate drawer header actions */}
          <div className="flex items-center shrink-0" style={{ marginLeft: 12 }}>
            <Button variant="ghost" iconOnly onClick={() => setExpanded(v => !v)} aria-label={expanded ? t('common:collapse') : t('common:expand')}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'none')}>
              {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </Button>
            <Button variant="ghost" iconOnly onClick={onClose} aria-label={t('common:close')}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'none')}>
              <X size={16} />
            </Button>
          </div>
        </div>

        {/* Bucket switcher (shared DrillTabs) — badge = the bucket's population (server total when given, else its rows) */}
        {tabs && tabs.length > 1 && activeTab && (
          <div className="shrink-0 px-4 py-3" style={{ borderBottom: '1px solid var(--hover-bg)' }}>
            <DrillTabs tabs={tabs.map(tb => ({ key: tb.key, label: tb.label, count: tb.total ?? tb.candidates.length, title: tb.title }))}
              active={activeTab} onChange={setActiveTab} />
          </div>
        )}

        {/* Search bar */}
        <div className="shrink-0 px-4 py-3" style={{ borderBottom: '1px solid var(--hover-bg)' }}>
          <div className="flex items-center gap-2 px-3 rounded-lg"
            style={{ background: 'var(--hover-bg)', border: '1px solid var(--border)' }}>
            <Search size={13} color="var(--text-muted)" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t('drilldown.searchFull')}
              className="flex-1 py-2 text-(--text) bg-transparent outline-none"
              style={{ border: 'none', fontSize: 12 }}
            />
          </div>
        </div>

        {/* Candidates list */}
        <div className="flex-1 overflow-auto">
          {filtered.length === 0 ? (
            <div className="flex items-center justify-center h-32 text-sm text-(--text-muted)">
              {t('candidates.empty')}
            </div>
          ) : (
            filtered.map((c, i) => {
              const initials       = `${c.firstname?.[0] || ''}${c.lastname?.[0] || ''}`.toUpperCase()
              const fullName       = `${c.firstname || ''} ${c.lastname || ''}`.trim()
              const isPlannedFuture = c.last_planned_shift && new Date(c.last_planned_shift) > new Date()

              return (
                <div key={c.id || i}
                  className="px-4 py-4 transition-colors"
                  style={{ borderBottom: '1px solid var(--hover-bg)' }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'none')}
                >
                  <div className="flex items-start gap-3">
                    {/* Avatar */}
                    <div className="flex items-center justify-center shrink-0 font-medium rounded-full"
                      style={{ width: 36, height: 36, background: 'var(--color-primary-bg)', color: 'var(--color-primary-text)', fontSize: 12 }}>
                      {initials || '?'}
                    </div>

                    <div className="flex-1 min-w-0">
                      {/* Name + status */}
                      <div className="flex items-center gap-2 mb-2">
                        <span className="font-medium text-(--text) truncate" style={{ fontSize: 13 }}>
                          {fullName || t('candidateDrawer.unknownName')}
                        </span>
                        <StatusBadge status={c.status} />
                      </div>

                      {/* Details grid */}
                      <div className="grid gap-1" style={{ gridTemplateColumns: '1fr 1fr' }}>
                        <InfoRow icon={Briefcase}    label={t('drilldown.fields.position')}     value={c.position} />
                        <InfoRow icon={Phone}        label={t('drilldown.fields.mobile')}       value={c.mobile} />
                        <InfoRow icon={Mail}         label={t('drilldown.fields.email')}        value={c.email} />
                        <InfoRow icon={Calendar}     label={t('drilldown.fields.registered')}   value={fmt(c.registration_date)} />
                        {/* LASTLOGIN-ROW-1 (Danny 04-12 "moet ook getoond worden bij Fabienne"): the row never disappears; a
                            candidate who never logged in reads it in the same warning idiom as "not planned". */}
                        <InfoRow icon={Clock}        label={t('drilldown.fields.lastLogin')}
                          value={c.last_login_at ? fmt(c.last_login_at) : t('drilldown.notLoggedIn')} highlight={!c.last_login_at} />
                        <InfoRow
                          icon={CalendarCheck}
                          label={t('drilldown.fields.plannedOn')}
                          value={c.last_planned_shift ? fmt(c.last_planned_shift) : t('drilldown.notPlanned')}
                          highlight={!isPlannedFuture}
                        />
                        <InfoRow icon={CalendarCheck} label={t('drilldown.fields.lastShift')}    value={fmt(c.last_worked_shift)} />
                        <InfoRow icon={Clock}         label={t('drilldown.fields.shiftsWorked')} value={c.number_of_times_worked ?? null} />
                        {(c.no_show_count ?? 0) > 0 && (
                          <InfoRow icon={Clock} label={t('drilldown.fields.noShows')} value={c.no_show_count} highlight />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between shrink-0 px-4 py-3"
          style={{ borderTop: '1px solid var(--border)', background: 'var(--hover-bg)' }}>
          <span className="text-xs text-(--text-muted)">
            {t('drilldown.shownOf', { shown: filtered.length, total: shown.length })}
          </span>
          <div className="flex items-center gap-2">
            {/* Jump to the standalone candidates table (closes the drawer first). */}
            <Button variant="primary" onClick={() => { onClose(); navigateToPage('shiftmanager.candidates-table') }}>
              {t('drilldown.viewDetails')}
              <ArrowRight size={13} />
            </Button>
            <Button variant="secondary" onClick={onClose}>
              {t('dr.close')}
            </Button>
          </div>
        </div>
    </DrawerPanelShell>
  )
}