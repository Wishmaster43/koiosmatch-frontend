/**
 * useShiftsChartData — regression test for the SM-2YR redesign: selecting 2 years
 * must never again explode into years × series bars (Danny 2026-07-06: "10
 * series-kolommen" for just 2 years, unreadable). With a single metric chosen, the
 * bar count equals the number of selected years, and only the older year is muted
 * via color-mix — the most recent year keeps the plain series colour.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useShiftsChartData } from './useShiftsChartData'
import api from '@/lib/api'

// unwrapList stays real so a mocked list response is parsed like the live one.
vi.mock('@/lib/api', async (importActual) => ({ ...(await importActual<typeof import('@/lib/api')>()), default: { get: vi.fn() } }))
const mockedGet = vi.mocked(api.get)

afterEach(() => vi.clearAllMocks())

// Fresh QueryClient per render — no cross-test cache bleed, no retries slowing failures.
function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

const baseArgs = {
  selectedMonths: Array.from({ length: 12 }, (_, i) => String(i + 1)),
  period: 'month',
  visible: ['total', 'unfilled', 'no_candidate', 'forecast', 'actual'],
  selectedJobTypes: [], selectedCustomers: [], selectedLocations: [],
  fixedCustomers: [], fixedLocationIds: [], fixedDepartmentId: null, fixedCandidateId: null,
  seriesLabel: (key: string) => key,
  locale: 'nl-NL',
}

describe('useShiftsChartData — blank job-type bucket (SM-REPORT-JOBTYPE-BLANK-FE-1)', () => {
  it('sends job_type[] with an empty value when the blank bucket is selected', async () => {
    mockedGet.mockImplementation(async (url: string) => ({
      data: url.includes('filter-options') ? { job_types: [], locations: [], job_type_blank: { value: '', label: 'Geen functie', blank: true } } : { data: [] },
    }) as never)
    renderHook(() => useShiftsChartData({ ...baseArgs, selectedYears: [2026], selectedJobTypes: [''] } as never), { wrapper })
    await waitFor(() => expect(mockedGet.mock.calls.some((c) => String(c[0]).startsWith('/sm_reports/shifts-per-month?'))).toBe(true))
    const url = String(mockedGet.mock.calls.find((c) => String(c[0]).startsWith('/sm_reports/shifts-per-month?'))?.[0])
    expect(url).toMatch(/[?&]job_type%5B%5D=(&|$)/)
  })
})

describe('useShiftsChartData — SM-2YR bar count', () => {
  it('single-year view is untouched: one bar per visible series', async () => {
    mockedGet.mockImplementation((url: string) => Promise.resolve({
      data: url.includes('filter-options') ? { job_types: [], locations: [] } : { data: [] },
    }))
    const { result } = renderHook(
      () => useShiftsChartData({ ...baseArgs, selectedYears: [2026], multiYearMetric: null }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.hoursBars).toHaveLength(5)
  })

  it('caps multi-year bars at one per selected year, not years × series', async () => {
    mockedGet.mockImplementation((url: string) => Promise.resolve({
      data: url.includes('filter-options') ? { job_types: [], locations: [] } : { data: [] },
    }))
    const { result } = renderHook(
      () => useShiftsChartData({ ...baseArgs, selectedYears: [2025, 2026], multiYearMetric: 'total' }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    // Was 2 years × 5 series = 10 before the redesign — now exactly 2 (one per year).
    expect(result.current.hoursBars).toHaveLength(2)
    // hoursBars carry the `_hours` suffix on seriesKey (see useShiftsChartData).
    expect(result.current.hoursBars.every((b) => b.seriesKey === 'total_hours')).toBe(true)
  })

  it('keeps the newest year at full colour and mutes the older year via color-mix', async () => {
    mockedGet.mockImplementation((url: string) => Promise.resolve({
      data: url.includes('filter-options') ? { job_types: [], locations: [] } : { data: [] },
    }))
    const { result } = renderHook(
      () => useShiftsChartData({ ...baseArgs, selectedYears: [2025, 2026], multiYearMetric: 'total' }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    const bar2026 = result.current.hoursBars.find((b) => b.year === 2026)!
    const bar2025 = result.current.hoursBars.find((b) => b.year === 2025)!
    expect(bar2026.fill).toBe(bar2026.color)
    expect(bar2025.fill).toContain('color-mix')
    expect(bar2026.name).toContain('2026')
    expect(bar2025.name).toContain('2025')
  })
})

// Wire: the English keys are the only ones read; a release-A dual-write row carries Dutch twins that are ignored.
describe('useShiftsChartData — wire normalisation', () => {
  const mount = async (row: Record<string, unknown>) => {
    mockedGet.mockImplementation((url: string) => Promise.resolve({
      data: url.includes('filter-options') ? { job_types: [], locations: [] } : { data: [row] },
    }))
    const { result } = renderHook(
      () => useShiftsChartData({ ...baseArgs, selectedYears: [2026], multiYearMetric: null }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    await waitFor(() => expect(result.current.chartData.find((d) => d._monthIndex === 3)?.['2026_total']).toBe(10))
    return result.current
  }
  const dualWrite = {
    maand: '2026-01', totaal: 99, totaal_uren: 999, geen_kandidaat: 9, geen_kandidaat_uren: 99,
    month: '2026-03', total: 10, total_hours: 80, no_candidate: 1, no_candidate_hours: 8,
  }
  const english = { month: '2026-03', total: 10, total_hours: 80, no_candidate: 1, no_candidate_hours: 8 }

  it('maps a release-A dual-write row onto the English chart keys from the English values', async () => {
    const r = await mount(dualWrite)
    const march = r.chartData.find((d) => d._monthIndex === 3)!
    expect(march['2026_total']).toBe(10)
    expect(march['2026_total_hours']).toBe(80)
    expect(r.hoursBars.some((b) => b.dataKey === '2026_total_hours')).toBe(true)
    expect(String(mockedGet.mock.calls.find((c) => String(c[0]).includes('shifts-per-month'))?.[0])).toMatch(/^\/sm_reports\/shifts-per-month\?/)
  })

  it('yields the identical chart entry for a dual-write row and an English-only row', async () => {
    const a = await mount(dualWrite)
    const entryA = a.chartData.find((d) => d._monthIndex === 3)
    const b = await mount(english)
    expect(b.chartData.find((d) => d._monthIndex === 3)).toEqual(entryA)
  })

  it('yields zero values for a row that carries only Dutch keys', async () => {
    mockedGet.mockImplementation((url: string) => Promise.resolve({
      data: url.includes('filter-options') ? { job_types: [], locations: [] } : { data: [{ maand: '2026-03', totaal: 10, totaal_uren: 80 }] },
    }))
    const { result } = renderHook(
      () => useShiftsChartData({ ...baseArgs, selectedYears: [2026], multiYearMetric: null }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    // The feed was requested and the March entry exists (the hook always builds the selected months), so a zero here
    // proves the Dutch keys were ignored rather than the row never having been read.
    expect(mockedGet.mock.calls.some((c) => String(c[0]).startsWith('/sm_reports/shifts-per-month?'))).toBe(true)
    const march = result.current.chartData.find((d) => d._monthIndex === 3)
    expect(march).toBeDefined()
    expect(march!['2026_total']).toBe(0)
    expect(march!['2026_total_hours']).toBe(0)
  })
})
