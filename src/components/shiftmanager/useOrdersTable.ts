/**
 * useOrdersTable — data layer for OrdersTable: loads the shift/order rows from
 * /sm_reports, owns paging (with persisted page size), and derives the enriched
 * + filtered + sorted rows and the status options. The UI filter state (month,
 * search, statuses, sort) is owned by the component and passed in.
 */
import { useState, useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { queryClient } from '@/lib/queryClient'
import { useAuth }            from '@/context/AuthContext'
import api                    from '@/lib/api'
import { useDefaultPageSize } from '@/lib/usePageSize'
import type { OrderRow, EnrichedOrderRow } from '@/types/shiftmanager'

const EMPTY_ORDERS: OrderRow[] = []

// Data layer for OrdersTable: server paging + row loading, plus the derived
// enrich/filter/sort pipeline over the loaded page (see file docblock above).
export function useOrdersTable({ selectedMonth, search, selectedStatuses, sort }: {
  selectedMonth: string
  search: string
  selectedStatuses: string[]
  sort: { key: string; dir: 'asc' | 'desc' }
}) {
  const defaultPageSize = useDefaultPageSize()
  const { refreshUser } = useAuth() ?? {}

  const [page,     setPage]     = useState(1)
  const [pageSize, setPageSize] = useState(defaultPageSize)

  // Reset to the first page when the month or page size changes.
  useEffect(() => { setPage(1) }, [selectedMonth, pageSize])

  // LIVE-DATA-1: the page lives in react-query under ['sm_orders', month, page, size]; a sync invalidates the prefix.
  // react-query drops a slower earlier response, so fast paging never shows a stale page; a failure is a real error, never the empty state (§3).
  const query = useQuery({
    queryKey: ['sm_orders', selectedMonth, page, pageSize],
    queryFn: async ({ signal }) => {
      const res = await api.get('/sm_reports/shifts-per-month/detail', {
        params: { ...(selectedMonth ? { month: selectedMonth } : {}), metric: 'total', per_page: pageSize, page },
        signal,
      })
      const body = res.data
      return {
        rows:     (body?.data ?? (Array.isArray(body) ? body : [])) as OrderRow[],
        total:    (body?.meta?.total ?? body?.total ?? 0) as number,
        lastPage: (body?.meta?.last_page ?? body?.last_page ?? 1) as number,
      }
    },
    retry: false,
  }, queryClient)
  const rows     = query.data?.rows ?? EMPTY_ORDERS
  const total    = query.data?.total ?? 0
  const lastPage = query.data?.lastPage ?? 1
  const loading  = query.isPending
  const error    = query.isError

  // Persist the chosen page size on the user profile.
  const handlePageSizeChange = async (newSize: number) => {
    setPageSize(newSize)
    try {
      await api.put('/auth/me', { default_per_page: newSize })
      await refreshUser?.()
    } catch { /* noop */ }
  }

  // Distinct own_status values on the current page, for the status filter's option list.
  const statusOptions = useMemo(() =>
    [...new Set(rows.map(r => r.own_status).filter((s): s is string => Boolean(s)))].sort(), [rows])

  // Enrich rows with derived display/sort keys.
  const enriched = useMemo<EnrichedOrderRow[]>(() => rows.map((r): EnrichedOrderRow => ({
    ...r,
    customer_name:          r.order?.customerLocation?.customer?.name ?? r.order?.customer?.name ?? '',
    location_name:          r.order?.customerLocation?.name ?? '',
    start_date:             r.start_time ? r.start_time.slice(0, 10) : '',
    cost_center_candidate:  r.cost_center_candidate ?? r.cost_center ?? '',
    cost_center_customer:   r.cost_center_customer ?? r.order?.cost_center ?? '',
    worked_hours_candidate: r.worked_hours_candidate ?? r.hours_worked ?? null,
    worked_hours_customer:  r.worked_hours_customer ?? r.billed_hours ?? null,
    order_ref:              r.order?.order_ref ?? '',
  })), [rows])

  // Narrows the enriched rows by the selected statuses and the free-text search
  // across order ref/customer/location/job-type.
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return enriched.filter(r => {
      if (selectedStatuses.length && !selectedStatuses.includes(r.own_status ?? '')) return false
      if (!q) return true
      return (
        (r.external_id    ?? '').toString().toLowerCase().includes(q) ||
        (r.order_ref      ?? '').toLowerCase().includes(q) ||
        (r.customer_name  ?? '').toLowerCase().includes(q) ||
        (r.location_name  ?? '').toLowerCase().includes(q) ||
        (r.job_type       ?? '').toLowerCase().includes(q)
      )
    })
  }, [enriched, search, selectedStatuses])

  // Applies the active column/direction on top of the filtered rows.
  const sorted = useMemo(() => {
    const { key, dir } = sort
    return [...filtered].sort((a, b) => {
      const av = String(a[key] ?? '').toLowerCase()
      const bv = String(b[key] ?? '').toLowerCase()
      if (av < bv) return dir === 'asc' ? -1 : 1
      if (av > bv) return dir === 'asc' ?  1 : -1
      return 0
    })
  }, [filtered, sort])

  return { rows, loading, total, lastPage, error, page, setPage, pageSize, handlePageSizeChange, statusOptions, sorted }
}
