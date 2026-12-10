/**
 * buildShiftsFilterGroups — pure builder for the right-panel filter groups of
 * ShiftsChartsBlock (period / years / months / series / job type / customer /
 * location). Customer + location groups are hidden when a fixed scope is set.
 * Receives the current selection + setters; returns the declarative group tree.
 */
import { monthAbbr, SERIES, YEAR_OPTIONS } from "./shiftsChartsConfig"
import type { BuildShiftsFilterGroupsArgs, ShiftFilterGroup } from '@/types/shiftmanager'

// See the file's top doc above for the shape this builds; a pure function so the caller memo only recomputes when a real input changes.
export function buildShiftsFilterGroups({
  t, locale, seriesLabel, period, selectedYears, selectedMonths, visible,
  selectedJobTypes, selectedCustomers, selectedLocations, filterOptions,
  fixedCustomers, fixedLocationIds,
  setPeriod, toggleYear, toggleMonth, setVisible,
  setSelectedJobTypes, setSelectedCustomers, setSelectedLocations,
}: BuildShiftsFilterGroupsArgs): ShiftFilterGroup[] {
  const groups: ShiftFilterGroup[] = [
    {
      key:      "period",
      label:    t('charts.filters.period'),
      selected: [period],
      options:  [
        { value: "month",   label: t('charts.filters.month') },
        { value: "quarter", label: t('charts.filters.quarter') },
      ],
      onToggle: (v) => setPeriod(v),
    },
    {
      key:      "years",
      label:    t('charts.filters.years'),
      selected: selectedYears.map(String),
      options:  YEAR_OPTIONS.map((y) => ({ value: String(y), label: String(y) })),
      onToggle: toggleYear,
    },
  ]

  if (period === "month") {
    groups.push({
      key:      "months",
      label:    t('charts.filters.months'),
      // selectedMonths is always the real set now (default = all 12), so no empty-means-all fallback.
      selected: selectedMonths.map(String),
      options:  Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: monthAbbr(locale, i) })),
      onToggle: toggleMonth,
    })
  }

  groups.push({
    key:      "series",
    label:    t('charts.filters.series'),
    selected: visible,
    options:  SERIES.map((s) => ({ value: s.key, label: seriesLabel(s.key) })),
    onToggle: (v) =>
      // Keep ≥1 series visible — never blank the chart.
      setVisible((prev) =>
        prev.includes(v) ? (prev.length > 1 ? prev.filter((k) => k !== v) : prev) : [...prev, v]
      ),
  })

  // SM-REPORT-JOBTYPE-BLANK-FE-1: the blank bucket is the server's own option (value '' = shifts without a job type), listed last.
  const blank = filterOptions.job_type_blank
  const jobTypeOptions = [
    ...filterOptions.job_types.map((j) => ({ value: j, label: j })),
    ...(blank ? [{ value: blank.value, label: blank.label }] : []),
  ]
  if (jobTypeOptions.length > 0) {
    groups.push({
      key:      "jobType",
      label:    t('charts.filters.jobType'),
      selected: selectedJobTypes,
      options:  jobTypeOptions,
      onToggle: (v) =>
        setSelectedJobTypes((prev) =>
          prev.includes(v) ? prev.filter((j) => j !== v) : [...prev, v]
        ),
    })
  }

  // Customer filter only when no fixed customer/location scope is set.
  if (fixedCustomers.length === 0 && fixedLocationIds.length === 0) {
    const customerOptions = [...new Set(
      filterOptions.locations.map(l => l.customer).filter((c): c is string => Boolean(c))
    )].sort().map(c => ({ value: c, label: c }))

    if (customerOptions.length > 0) {
      groups.push({
        key:      "customer",
        label:    t('charts.filters.customer'),
        type:     "search-select",
        selected: selectedCustomers,
        options:  customerOptions,
        onToggle: (v) =>
          setSelectedCustomers((prev) =>
            prev.includes(v) ? prev.filter((c) => c !== v) : [...prev, v]
          ),
      })
    }
  }

  // Location filter only when no fixed locations are set.
  if (fixedLocationIds.length === 0) {
    const locationOptions = filterOptions.locations
      .filter(l => {
        if (fixedCustomers.length > 0) return fixedCustomers.includes(l.customer ?? '')
        return selectedCustomers.length === 0 || selectedCustomers.includes(l.customer ?? '')
      })
      .map(l => ({ value: String(l.id), label: l.name }))

    if (locationOptions.length > 0) {
      groups.push({
        key:      "location",
        label:    t('charts.filters.location'),
        type:     "search-select",
        selected: selectedLocations,
        options:  locationOptions,
        onToggle: (v) =>
          setSelectedLocations((prev) =>
            prev.includes(v) ? prev.filter((l) => l !== v) : [...prev, v]
          ),
      })
    }
  }

  return groups
}
