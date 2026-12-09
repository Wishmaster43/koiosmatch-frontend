/**
 * useWhatsAppData — the data layer for WhatsAppPage (§3): loads the four
 * dashboard sources in parallel (stats / messages / escalations / activity),
 * each with its own loading flag, and exposes a `reload` for the refresh button.
 * A 404 on /whatsapp/stats means "no connection" (handled by the page), not an
 * error.
 *
 * WA-KPI9-1: messages/escalations/activity used to swallow every failure into a
 * silent empty array — fine for the feed/list UI (an empty list already renders
 * its own "no data" state), but NOT fine for a KPI number derived from that array
 * (escalations-without-reply, today's inbound/outbound split): an empty array
 * from a failed request must render the house dash, never a real "0" (§0 no
 * fabricated numbers). `errors` exposes which of the three failed so the page can
 * tell "genuinely zero" apart from "we don't know".
 */
import { useState, useMemo, useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import api, { unwrapList } from '@/lib/api'
import { queryClient } from '@/lib/queryClient'
import type { WaStats, WaMessage, WaEscalation, WaActivityDatum } from '@/types/whatsapp'

interface WaLoading { stats: boolean; messages: boolean; escalations: boolean; activity: boolean }
interface WaErrors { messages: boolean; escalations: boolean; activity: boolean }

// LIVE-DATA-1: every WhatsApp query lives under this prefix; reload() invalidates it.
export const WHATSAPP_KEY = ['whatsapp'] as const
// Poll cadence of the dashboard sources; react-query pauses it on a hidden tab.
const POLL_MS = 30_000

// The cached message list: rows plus the server's end-of-archive signal.
interface MessagesPage { rows: WaMessage[]; exhausted: boolean }

// Full K-194 server-side message filter set (WA-MSG-TABLE-1 → stage B, 25-08):
// the right-panel groups feed this object straight into GET /whatsapp/messages'
// query params. `direction`/`status` stay single-value (the endpoint validates
// them as SCALARS, `in:...` — never a list); every other axis is a real array
// per the contract (getWhatsappMessages in api-generated.ts).
export interface WaMessageFilters {
  direction?: string[]
  status?: string[]
  type?: string[]
  priority?: boolean
  purpose?: string[]
  template?: string[]
  owner?: string[]
  number?: string[]
  channel?: string[]
  from?: string
  to?: string
  sort?: 'asc' | 'desc'
}

// WA-MSG-TABLE-1 FIX (26-08): the endpoint validates direction/status as SCALARS
// (a comma-joined value 422s); the right-panel groups are single-select radios,
// so the single value is taken, never joined. Arrays go out as arrays, `priority`
// as 1/0 (Laravel's boolean rule rejects "true"), unset axes are omitted.
function buildMessageParams(filters: WaMessageFilters) {
  const direction = filters.direction?.[0]
  const status = filters.status?.[0]
  return {
    per_page: 50,
    ...(direction ? { direction } : {}),
    ...(status ? { status } : {}),
    ...(filters.type?.length ? { type: filters.type } : {}),
    ...(filters.priority !== undefined ? { priority: filters.priority ? 1 : 0 } : {}),
    ...(filters.purpose?.length ? { purpose: filters.purpose } : {}),
    ...(filters.template?.length ? { template: filters.template } : {}),
    ...(filters.owner?.length ? { owner: filters.owner } : {}),
    ...(filters.number?.length ? { number: filters.number } : {}),
    ...(filters.channel?.length ? { channel: filters.channel } : {}),
    ...(filters.from ? { from: filters.from } : {}),
    ...(filters.to ? { to: filters.to } : {}),
    ...(filters.sort ? { sort: filters.sort } : {}),
  }
}

// Oldest `sent_at` among the loaded rows: the cursor for the older-page request.
const oldestSentAt = (rows: WaMessage[]) =>
  rows.reduce((min, m) => (m.sent_at && (!min || m.sent_at < min) ? m.sent_at : min), '' as string)

// Appends a page of older rows, deduplicated on id.
const appendOlder = (prev: WaMessage[], older: WaMessage[]) => {
  const known = new Set(prev.map(m => m.id))
  return [...prev, ...older.filter(m => !known.has(m.id))]
}

// The WhatsApp screen's whole data layer: stats, messages (with older-page loading), escalations and activity, each with its own error state.
export function useWhatsAppData(filters: WaMessageFilters = {}) {
  const [loadingMoreMessages, setLoadingMoreMessages] = useState(false)
  const filtersSignature = JSON.stringify(filters)
  // Params are rebuilt only when the filter content changes (a fresh-but-equal object is ignored).
  const params = useMemo(() => buildMessageParams(JSON.parse(filtersSignature) as WaMessageFilters), [filtersSignature])
  const messagesKey = useMemo(() => [...WHATSAPP_KEY, 'messages', params] as const, [params])

  // Stats: a 404 means "no connection" (null sentinel), anything else is an error.
  const statsQuery = useQuery({
    queryKey: [...WHATSAPP_KEY, 'stats'],
    queryFn: async ({ signal }): Promise<WaStats | null> => {
      try { return (await api.get('/whatsapp/stats', { signal })).data as WaStats }
      catch (err) {
        if ((err as { response?: { status?: number } }).response?.status === 404) return null
        throw err
      }
    },
    refetchInterval: POLL_MS,
  }, queryClient)

  // Escalations feed (WA-KPI9-1: a failure flags errors.escalations, never a fake zero).
  const escalationsQuery = useQuery({
    queryKey: [...WHATSAPP_KEY, 'escalations'],
    queryFn: async ({ signal }) => unwrapList<WaEscalation>(await api.get('/whatsapp/escalations', { signal })).rows,
    refetchInterval: POLL_MS,
  }, queryClient)

  // Activity chart data.
  const activityQuery = useQuery({
    queryKey: [...WHATSAPP_KEY, 'activity'],
    queryFn: async ({ signal }) => unwrapList<WaActivityDatum>(await api.get('/whatsapp/activity', { signal })).rows,
    refetchInterval: POLL_MS,
  }, queryClient)

  // Messages first page; a refetch keeps already loaded older rows so scrolling back survives a focus refresh.
  const messagesQuery = useQuery({
    queryKey: messagesKey,
    queryFn: async ({ signal }): Promise<MessagesPage> => {
      const fresh = unwrapList<WaMessage>(await api.get('/whatsapp/messages', { params, signal })).rows
      const prev = queryClient.getQueryData<MessagesPage>(messagesKey)
      if (!prev) return { rows: fresh, exhausted: false }
      const cursor = oldestSentAt(fresh)
      const keptOlder = prev.rows.filter(m => cursor && m.sent_at && m.sent_at < cursor)
      return { rows: appendOlder(fresh, keptOlder), exhausted: prev.exhausted }
    },
  }, queryClient)

  const messages = messagesQuery.data?.rows ?? []
  const messagesExhausted = messagesQuery.data?.exhausted ?? false

  // K-176 (live) — cursor page back from the oldest loaded `sent_at`, appended into the cache entry.
  // End-of-archive comes from the server's `has_older`, never from page size.
  const loadMoreMessages = useCallback(() => {
    const current = queryClient.getQueryData<MessagesPage>(messagesKey)
    if (loadingMoreMessages || !current || current.exhausted || current.rows.length === 0) return
    const oldest = oldestSentAt(current.rows)
    if (!oldest) return
    setLoadingMoreMessages(true)
    api.get('/whatsapp/messages', { params: { ...params, before: oldest } })
      .then(r => {
        const older = unwrapList<WaMessage>(r).rows
        const hasOlder = (r?.data as { has_older?: boolean } | undefined)?.has_older
        queryClient.setQueryData<MessagesPage>(messagesKey, prev => prev && ({
          rows: appendOlder(prev.rows, older),
          exhausted: hasOlder === false ? true : prev.exhausted,
        }))
      })
      .catch(() => { void queryClient.invalidateQueries({ queryKey: messagesKey }) })
      .finally(() => setLoadingMoreMessages(false))
  }, [loadingMoreMessages, messagesKey, params])

  // Refresh button: invalidate every WhatsApp query (dashboard feeds included).
  const reload = useCallback(() => { void queryClient.invalidateQueries({ queryKey: WHATSAPP_KEY }) }, [])

  const loading: WaLoading = {
    stats: statsQuery.isLoading, messages: messagesQuery.isLoading,
    escalations: escalationsQuery.isLoading, activity: activityQuery.isLoading,
  }
  const errors: WaErrors = { messages: messagesQuery.isError, escalations: escalationsQuery.isError, activity: activityQuery.isError }
  // Last successful refresh across the four sources (falls back to "now" before the first one lands).
  const stamp = Math.max(statsQuery.dataUpdatedAt, messagesQuery.dataUpdatedAt, escalationsQuery.dataUpdatedAt, activityQuery.dataUpdatedAt)
  const [mountedAt] = useState(() => new Date())
  const lastRefresh = useMemo(() => (stamp ? new Date(stamp) : mountedAt), [stamp, mountedAt])

  return {
    stats: statsQuery.data ?? null, messages, escalations: escalationsQuery.data ?? [], activity: activityQuery.data ?? [],
    loading, errors, lastRefresh, noConnection: statsQuery.data === null, reload,
    loadMoreMessages, loadingMoreMessages, messagesExhausted,
  }
}
