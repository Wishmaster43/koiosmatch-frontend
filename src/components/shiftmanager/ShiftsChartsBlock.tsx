/**
 * ShiftsChartsBlock — two side-by-side charts: total hours (left) and number of
 * shifts (right). Reads its filters from RightPanelContext (no own filter button).
 * Thin container: owns the UI filter state, delegates data to useShiftsChartData
 * and the filter tree to buildShiftsFilterGroups, and renders the two cards.
 *
 * Props (the "fixed*" ones are always sent and not shown as toggleable filters):
 *   filterKey         — unique key for RightPanelContext (default 'shifts-charts')
 *   fixedCustomers    — customer names always included in the query
 *   fixedLocationIds  — location id strings always included
 *   fixedDepartmentId — department id string always included
 *   fixedCandidateId  — candidate id string always included
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation }     from "react-i18next"
import { labelOrRaw }         from "@/lib/labelOrRaw"
import ShiftsDrillDownDrawer  from "./ShiftsDrillDownDrawer"
import DrillTabs              from "@/components/ui/DrillTabs"
import { useRightPanel }      from "@/context/RightPanelContext"
import { SERIES, CURRENT_YEAR } from "./shiftsChartsConfig"
import { BarChartWidget, YearIndicator, ChartCard, ShiftsDataTable, PctToggle } from "./shiftsChartsWidgets"
import { useShiftsChartData } from "./useShiftsChartData"
import SmSyncButton            from "./SmSyncButton"
import { buildShiftsFilterGroups } from "./buildShiftsFilterGroups"
import { useSavedShiftFilters } from "./useSavedShiftFilters"
import type { ShiftFilterState } from "./useSavedShiftFilters"
import { useShiftsBreakdown, BREAKDOWN_PALETTE } from "./useShiftsBreakdown"
import { useSmLastSync } from "./useSmLastSync"
import ShiftsBreakdownCharts from "./ShiftsBreakdownCharts"
import InsightsRow from "@/components/insights/InsightsRow"
import type { KpiSpec, DonutSpec } from "@/components/insights/InsightsRow"
import type { ShiftsChartDatum, ShiftBar } from '@/types/shiftmanager'
import { formatNumber } from '@/lib/formatters'
import { useDateFormat } from '@/lib/datetime'
import SegmentedControl from '@/components/ui/SegmentedControl'
import { Caption } from '@/components/ui/typography'

// Thin container for the shifts hours/count charts + tables: owns UI filter state,
// registers it into the right filter panel, and renders the two ChartCards + drill-down.
export default function ShiftsChartsBlock({
  filterKey         = 'shifts-charts',
  fixedCustomers:    fixedCustomersProp   = [],
  fixedLocationIds:  fixedLocationIdsProp = [],
  fixedDepartmentId = null,
  fixedCandidateId  = null,
  leadingKpis,
  leadingDonuts,
}: {
  filterKey?: string
  fixedCustomers?: string[]
  fixedLocationIds?: string[]
  fixedDepartmentId?: string | null
  fixedCandidateId?: string | null
  // When present (dashboard), a combined InsightsRow is rendered on top with these
  // candidate cards + the filter-driven shift cards (hour tiles + klant/functie donuts).
  leadingKpis?: KpiSpec[]
  leadingDonuts?: DonutSpec[]
}) {
  const { t, i18n } = useTranslation('shiftmanager')
  // App-wide active locale (§5) — feeds the "last sync" timestamp below and the
  // month-abbreviation labels in the chart data + filter groups, instead of a
  // hardcoded 'nl-NL' toLocaleString.
  const { formatDateTime, locale } = useDateFormat()
  // Stable series-label resolver (memoised so derived bars don't recompute each render); series keys are server words.
  const seriesLabel = useCallback((key: string) => labelOrRaw(t, i18n, `charts.series.${key}`, key, 'shiftmanager'), [t, i18n])

  // Stabilise array props so they keep the same reference across renders
  // (a default [] in props would otherwise cause an infinite re-render loop).
  const fixedCustomers   = useMemo(() => fixedCustomersProp,
    [fixedCustomersProp.join(',')])   // eslint-disable-line
  // Same reference-stabilising trick as fixedCustomers above, keyed on the joined values.
  const fixedLocationIds = useMemo(() => fixedLocationIdsProp,
    [fixedLocationIdsProp.join(',')]) // eslint-disable-line

  // ── Filter state ──────────────────────────────────────────────────────────
  const [selectedYears,      setSelectedYears]      = useState<number[]>([CURRENT_YEAR])
  // All 12 months selected by default (explicit set, never "empty means all"): the toggle
  // then removes/adds one at a time and the chart always follows this set, chronologically.
  const [selectedMonths,     setSelectedMonths]     = useState<string[]>(() => Array.from({ length: 12 }, (_, i) => String(i + 1)))
  const [period,             setPeriod]             = useState("month")
  const [visible,            setVisible]            = useState<string[]>(SERIES.map((s) => s.key))
  const [selectedJobTypes,   setSelectedJobTypes]   = useState<string[]>([])
  const [selectedCustomers,  setSelectedCustomers]  = useState<string[]>([])
  const [selectedLocations,  setSelectedLocations]  = useState<string[]>([])
  const [drill,              setDrill]              = useState<{ baseQuery: string; metric: string; year: number; yearSuffix: string; initialPeriod: string } | null>(null)
  // SM-2YR: which single metric drives the chart/table once 2+ years are selected
  // (null = "follow the first visible series"); irrelevant/untouched in single-year view.
  const [multiYearMetric,    setMultiYearMetric]    = useState<string | null>(null)
  // Only the series the user has toggled on are candidates for the multi-year metric picker.
  const metricOptions = useMemo(() => SERIES.filter((s) => visible.includes(s.key)), [visible])
  const effectiveMultiYearMetric = metricOptions.find((s) => s.key === multiYearMetric)?.key ?? metricOptions[0]?.key ?? null

  // ── Data layer ──────────────────────────────────────────────────────────────
  const { loading, error, filterOptions, chartData, shiftBars, hoursBars, multiYear, queryString, hourStats } =
    useShiftsChartData({
      selectedYears, selectedMonths, period, visible,
      selectedJobTypes, selectedCustomers, selectedLocations,
      fixedCustomers, fixedLocationIds, fixedDepartmentId, fixedCandidateId,
      seriesLabel, multiYearMetric: effectiveMultiYearMetric, locale,
    })

  // Shift breakdown (klant/functie) + shift KPI cards (only when this block drives the
  // KPI row on the dashboard). Everything follows the applied filter. The Uren/Diensten
  // toggle switches the open + this-month tiles and the two breakdown charts (Danny).
  const showKpiRow = !!leadingKpis
  // SM-SYNC-KIND-STAMP-1: the shifts charts show the shifts sync stamp (connection stamp on an older server).
  const lastSync = useSmLastSync(showKpiRow, 'shifts')
  const [shiftUnit, setShiftUnit] = useState<'hours' | 'count'>('hours')
  // Waarden/% per data-table (on the card title row now — more space for the table).
  const [hoursPct,  setHoursPct]  = useState(false)
  const [shiftsPct, setShiftsPct] = useState(false)
  const { customerRows, functionRows, activeCustomers, plannedCustomers, isLoading: breakdownLoading, isError: breakdownError } = useShiftsBreakdown(queryString)
  // GETALLEN-1: format on the active locale, not the pure helper's nl-NL default.
  const fmtN = (n: number) => formatNumber(Math.round(n), locale)
  const isH = shiftUnit === 'hours'
  const H = hourStats.filterHours, C = hourStats.filterShifts, MH = hourStats.monthHours, MC = hourStats.monthShifts
  const val = (h: number, c: number) => fmtN(isH ? h : c)  // hours or shifts, per the toggle

  // #6 Open shifts per function — mini stacked bar in the tile (Danny: a donut doesn't fit).
  // Breakdown data is what feeds the bar's segments; a failed/loading breakdown must
  // never render as "zero open shifts by function" (D8) — suppress the bar honestly instead.
  const breakdownUnavailable = breakdownLoading || breakdownError
  const funcSegs  = functionRows.slice(0, 6).map((r, i) => ({ label: r.label || '—', value: isH ? Number(r.hours) || 0 : Number(r.count) || 0, color: BREAKDOWN_PALETTE[i % BREAKDOWN_PALETTE.length] }))
  const funcTotal = funcSegs.reduce((s, x) => s + x.value, 0)
  const openFuncBar = (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, lineHeight: 1, color: 'var(--color-warning-text)' }}>{val(H.no_candidate, C.no_candidate)}</div>
      {!breakdownUnavailable && (
        <div style={{ display: 'flex', height: 9, borderRadius: 5, overflow: 'hidden', marginTop: 8, background: 'var(--hover-bg)' }}>
          {funcTotal > 0 && funcSegs.map(seg => (
            <div key={seg.label} title={`${seg.label}: ${fmtN(seg.value)}`}
              style={{ width: `${(seg.value / funcTotal) * 100}%`, background: seg.color }} />
          ))}
        </div>
      )}
    </div>
  )

  const kpiRow: KpiSpec[] = [
    ...(leadingKpis ?? []),                                             // Worked/Active · New · Attention
    { key: 'forecast_month',   label: t('dashboard.stats.forecastMonth'), value: val(MH.forecast, MC.forecast),          color: 'var(--color-secondary)' },
    { key: 'open',             label: isH ? t('dashboard.stats.openHours') : t('dashboard.stats.openShifts'), value: val(H.no_candidate, C.no_candidate), color: 'var(--color-warning-text)' },
    { key: 'open_functions',   label: t('dashboard.stats.openByFunction'), render: openFuncBar },  // #6 mini stacked bar
    // Active customers: scheduled / total-active (e.g. 5/7), test customer already excluded.
    // A failed/loading breakdown must not render as "0/0" — an honest dash instead (D8).
    { key: 'active_customers', label: t('dashboard.stats.activeCustomers'), value: breakdownUnavailable ? null : `${fmtN(plannedCustomers)}/${fmtN(activeCustomers)}`, color: 'var(--color-secondary)' },
    // #8/#9 still to be decided (Danny) — for now Unfilled + Actual this month.
    { key: 'unfilled',         label: t('dashboard.stats.unfilled'),      value: val(H.unfilled, C.unfilled),  color: 'var(--color-danger-text)' },
    { key: 'actual_month',     label: t('dashboard.stats.actualMonth'),   value: val(MH.actual, MC.actual),        color: 'var(--color-success-text)' },
  ]
  const donutRow: DonutSpec[] = [...(leadingDonuts ?? [])]

  // Location id → { name, customer } so the drill-down totals can show real customer
  // names (the detail rows only carry a customer_external_id).
  const locationMeta = useMemo(() => {
    const m = new Map<string, { name?: string; customer?: string }>()
    for (const l of filterOptions.locations) m.set(String(l.id), { name: l.name, customer: l.customer as string | undefined })
    return m
  }, [filterOptions.locations])

  // ── Drill-down ────────────────────────────────────────────────────────────
  // A period key encodes the month/quarter of a chart datum (year lives on the drill).
  const periodKeyOf = (d: ShiftsChartDatum) => period === "quarter" ? `Q:${d._quarter ?? d.label}` : `M:${d._monthIndex ?? 1}`

  // User clicked a chart bar or table cell: build the detail query for that
  // period/metric (filters only — metric and period are chosen inside the drawer)
  // and open the drill-down drawer on it.
  const handleBarClick = (datum: ShiftsChartDatum, barMeta: ShiftBar) => {
    const { year, seriesKey } = barMeta
    const baseMetric = seriesKey.replace("_hours", "")
    // baseQuery = filters only. NEITHER metric NOR period is baked in — the drawer
    // appends the chosen series (chips) and pages the month itself (Danny: één standaard).
    const params = new URLSearchParams()
    selectedJobTypes.forEach((j) => params.append("job_type[]", j))
    selectedLocations.forEach((l) => params.append("location_id[]", l))
    fixedLocationIds.forEach((l)  => params.append("location_id[]", l))
    if (fixedDepartmentId) params.append("department_id[]", fixedDepartmentId)
    if (fixedCandidateId)  params.append("candidate_id[]",  fixedCandidateId)

    const yearSuffix = multiYear ? ` '${String(year).slice(2)}` : ""
    setDrill({ baseQuery: params.toString(), metric: baseMetric, year, yearSuffix, initialPeriod: periodKeyOf(datum) })
  }

  // Add/remove a year, keeping at least one selected.
  const toggleYear = (v: string) =>
    setSelectedYears((prev) => {
      const n = Number(v)
      if (prev.includes(n)) return prev.length > 1 ? prev.filter((y) => y !== n) : prev
      return [...prev, n].sort()
    })

  // Add/remove a month — keep ≥1 selected and always numerically sorted, so the
  // chart never collapses to one month and shows Mei·Juni·Juli regardless of click order.
  const toggleMonth = (v: string) =>
    setSelectedMonths((prev) =>
      prev.includes(v)
        ? (prev.length > 1 ? prev.filter((m) => m !== v) : prev)
        : [...prev, v].sort((a, b) => Number(a) - Number(b))
    )

  // SM-2YR: the metric picker's tabs + the per-year tint for the YearIndicator dots,
  // both derived from the already-computed hoursBars (one per selected year once
  // multiYear, sharing colour/fill with the shifts chart).
  const metricTabs = useMemo(() => metricOptions.map((s) => ({ key: s.key, label: seriesLabel(s.key) })), [metricOptions, seriesLabel])
  // Per-year dot colours for YearIndicator, taken from the already-computed hours bars
  // so the legend dots always match the actual bar fill for that year.
  const yearColors = useMemo(() => selectedYears.map((y) => hoursBars.find((b) => b.year === y)?.fill), [selectedYears, hoursBars])

  const periodLabel = t('charts.periodLabel', {
    years: selectedYears.join(", "),
    unit:  period === "quarter" ? t('charts.perQuarterUnit') : t('charts.perMonthUnit'),
  })

  // Save/load named filter sets — lives IN the right filter panel (localStorage
  // interim; swaps to /sm_reports/saved-filters when SM-FILT-SAVE lands). Scoped
  // per page via filterKey, so it only appears where it's registered.
  const { saved, save, remove, setDefault, defaultState } = useSavedShiftFilters(`sm-saved-filters:${filterKey}`)
  // Restore a saved (or default) filter set onto the live UI state in one go (the series
  // ids are already English: useSavedShiftFilters.read() migrates legacy presets on load).
  const applyFilterState = useCallback((s: ShiftFilterState) => {
    setSelectedYears(s.selectedYears); setSelectedMonths(s.selectedMonths); setPeriod(s.period)
    setVisible(s.visible); setSelectedJobTypes(s.selectedJobTypes)
    setSelectedCustomers(s.selectedCustomers); setSelectedLocations(s.selectedLocations)
  }, [])

  // Apply the default saved filter once on mount (Danny: "isn't it loaded by default?").
  const appliedDefaultRef = useRef(false)
  // Runs once: applies the saved default filter set the first time it becomes available,
  // guarded by the ref so a later defaultState change never re-applies it mid-session.
  useEffect(() => {
    if (appliedDefaultRef.current || !defaultState) return
    applyFilterState(defaultState)
    appliedDefaultRef.current = true
  }, [defaultState, applyFilterState])

  // ── Filter groups for the right sidebar ───────────────────────────────────
  // A saved-filters group is pinned on top; the SM groups opt out of the chip
  // summary (noChip) — with every month/series selected by default it was noise.
  const filterGroups = useMemo(() => {
    const filterState: ShiftFilterState = { selectedYears, selectedMonths, period, visible, selectedJobTypes, selectedCustomers, selectedLocations }
    return [
      { key: `${filterKey}-saved`, type: 'saved-filters', label: t('savedFilters.title'),
        value: JSON.stringify(filterState), selected: saved.map(s => s.id),
        saved, onSave: (name: string) => save(name, filterState), onLoad: applyFilterState, onDelete: remove, onSetDefault: setDefault },
      ...buildShiftsFilterGroups({
        t, locale, seriesLabel, period, selectedYears, selectedMonths, visible,
        selectedJobTypes, selectedCustomers, selectedLocations, filterOptions,
        fixedCustomers, fixedLocationIds,
        setPeriod, toggleYear, toggleMonth, setVisible,
        setSelectedJobTypes, setSelectedCustomers, setSelectedLocations,
      }).map(g => ({ ...g, noChip: true })),
    ]
  }, [t, locale, seriesLabel, period, selectedYears, selectedMonths, visible, selectedJobTypes,
      selectedCustomers, selectedLocations, filterOptions, fixedCustomers, fixedLocationIds,
      filterKey, saved, save, remove, setDefault, applyFilterState])

  // Sync the groups into the right panel.
  const { registerFilters, unregisterFilters } = useRightPanel()
  // Re-registers this page's filter groups whenever they change; unregisters on
  // unmount/filterKey change so a stale group never lingers in the shared panel.
  useEffect(() => {
    registerFilters(filterKey, filterGroups)
    return () => unregisterFilters(filterKey)
  }, [filterKey, filterGroups, registerFilters, unregisterFilters])

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <>
      {/* Combined, filter-driven KPI row (dashboard only): candidate cards + shift cards */}
      {showKpiRow && (
        <>
          {/* Data freshness + SYNC-1 sync button (left) · Uren/Diensten toggle (right) */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 0 8px', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Caption as="span">
                {lastSync && t('charts.lastSync', { time: formatDateTime(lastSync) })}
              </Caption>
              <SmSyncButton />
            </div>
            {/* Uren/Diensten unit toggle — the shared compact SegmentedControl (§4 CHIP-TINT-1), never a hand-rolled pill button. */}
            <SegmentedControl size="compact" ariaLabel={t('charts.unitToggleLabel')}
              value={shiftUnit} onChange={v => setShiftUnit(v as 'hours' | 'count')}
              options={[
                { value: 'hours', label: t('charts.inHours') },
                { value: 'count', label: t('charts.inShifts') },
              ]} />
          </div>
          <InsightsRow donuts={donutRow} kpis={kpiRow} padding="0 0 16px" />
        </>
      )}

      {/* SM-2YR: single-metric picker — only relevant once 2+ years are selected, since
          the chart/table then show one metric's year-over-year bars instead of every
          visible series (avoids the years × series explosion). */}
      {multiYear && metricTabs.length > 1 && (
        <div className="mb-3 flex items-center gap-2 flex-wrap">
          <Caption as="span">{t('charts.multiYearMetric')}</Caption>
          <DrillTabs tabs={metricTabs} active={effectiveMultiYearMetric ?? ''} onChange={setMultiYearMetric} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard title={t('charts.hours')} subtitle={periodLabel} loading={loading} error={error}>
          <YearIndicator years={selectedYears} colors={yearColors} />
          <BarChartWidget data={chartData} bars={hoursBars} onBarClick={handleBarClick} />
        </ChartCard>

        <ChartCard title={t('charts.shifts')} subtitle={periodLabel} loading={loading} error={error}>
          <YearIndicator years={selectedYears} colors={yearColors} />
          <BarChartWidget data={chartData} bars={shiftBars} onBarClick={handleBarClick} />
        </ChartCard>
      </div>

      {/* Same data as a table under each chart (hours + shifts per month, with totals).
          SM-2YR: multiYear repurposes the pct toggle as "Δ vs previous year" (deltaMode)
          since there is no per-year Totaal column left to divide by once only one
          metric is on screen. */}
      <div className="grid grid-cols-1 gap-4 mt-4 lg:grid-cols-2">
        <ChartCard title={t('charts.hoursTable')} subtitle={periodLabel} loading={loading} error={error}
          action={<PctToggle pct={hoursPct} onChange={setHoursPct} deltaMode={multiYear} />}>
          <ShiftsDataTable data={chartData} bars={hoursBars} monthLabel={t('charts.periodCol')} totalLabel={t('charts.totalRow')} multiYear={multiYear} onCellClick={handleBarClick} pct={hoursPct} deltaMode={multiYear} />
        </ChartCard>
        <ChartCard title={t('charts.shiftsTable')} subtitle={periodLabel} loading={loading} error={error}
          action={<PctToggle pct={shiftsPct} onChange={setShiftsPct} deltaMode={multiYear} />}>
          <ShiftsDataTable data={chartData} bars={shiftBars} monthLabel={t('charts.periodCol')} totalLabel={t('charts.totalRow')} multiYear={multiYear} onCellClick={handleBarClick} pct={shiftsPct} deltaMode={multiYear} />
        </ChartCard>
      </div>

      {/* SM-CHARTS2: open shifts per customer + per function (dashboard only) */}
      {showKpiRow && (
        <ShiftsBreakdownCharts customerRows={customerRows} functionRows={functionRows} unit={shiftUnit}
          loading={breakdownLoading} error={breakdownError ? t('charts.loadError') : null} />
      )}

      {drill && (() => {
        // Periods to page through = the selected buckets (months/quarters), in filter order.
        const periods = chartData.map(d => ({ key: periodKeyOf(d), label: String(d.label) }))
        // period key → detail query params for the drill's year.
        const periodParam = (key: string) => key.startsWith('Q:')
          ? `quarter=${encodeURIComponent(key.slice(2))}&year=${drill.year}`
          : `month=${drill.year}-${String(Number(key.slice(2))).padStart(2, '0')}`
        return (
          <ShiftsDrillDownDrawer
            metric={drill.metric}
            metricOptions={SERIES.map(s => ({ value: s.key, label: seriesLabel(s.key) }))}
            periods={periods}
            initialPeriod={drill.initialPeriod}
            buildUrl={(m, pk) => `/sm_reports/shifts-per-month/detail?${drill.baseQuery}${drill.baseQuery ? '&' : ''}${periodParam(pk)}&metric=${m}`}
            titleFor={(m, pk) => `${seriesLabel(m)}${drill.yearSuffix} — ${periods.find(p => p.key === pk)?.label ?? ''}`}
            countFor={(m, pk) => { const d = chartData.find(x => periodKeyOf(x) === pk); return d ? Number(d[`${drill.year}_${m}`] || 0) : 0 }}
            onClose={() => setDrill(null)}
            locationMeta={locationMeta}
          />
        )
      })()}
    </>
  )
}
