/**
 * useOutreachCampaigns — loads the campaign list and exposes optimistic list
 * mutations, so the container can switch between list/create/detail without
 * refetching while create/update/delete keep the table in sync.
 */
import { useQuery } from '@tanstack/react-query'
import { queryClient } from '@/lib/queryClient'
import { listCampaigns } from '../data/outreachApi'

export interface Campaign {
  id: string
  // NUMMER-3: immutable human-readable display number (B-4), shown as a copy chip
  // next to the title (OutreachCampaignResource::reference_number).
  reference_number?: string
  name?: string
  channel?: 'call' | 'email' | 'whatsapp' | string
  status?: 'draft' | 'active' | 'done' | string
  owner?: { id: string; name: string } | null
  targets_count?: number
  target_count?: number
  created_at?: string
  // Archive state for banners/toggles (W2 delivered, measured: OutreachCampaignResource
  // carries both fields on the list row and the detail).
  archived?: boolean
  deleted_at?: string | null
  // TRASH-OVERAL-2: two-step trash lifecycle + the pending-erase stamp (list resource).
  lifecycle?: 'active' | 'archived' | 'pending_erase' | string
  pending_erase_at?: string | null
  // MODULE-FACE-BEVRIES: BE lane G2 types only; no screen shows or sends the branch until Danny's go.
  location_id?: string | null
  location?: { id: string; name: string } | null
  // Tenant custom-field values (§3B "Custom fields").
  custom_fields?: Record<string, unknown>
  [key: string]: unknown
}

// OutreachCampaignController's filterRules() caps per_page at `between:1,200`. Fixed
// 2026-08-05 (audit: "Call lists don't even have a footer?? ... rows per page not
// applied everywhere"): this hook used to call GET /outreach-campaigns with NO per_page/
// page at all, so the controller's own default (25) silently capped the whole list —
// and OutreachPage had no PaginationBar at all to reveal the truncation (mirrors the
// "84 vs 25" bug useMatches.ts already fixed for matches). Now fetches the FULL set
// via a page loop, safety-capped at 5 pages (1000 rows), same scale as useMatches.
// BE silently clamps per_page via PageSize::from(request, 25, 100) (validation says 500): request the effective cap.
export const OUTREACH_MAX_PER_PAGE = 100
const OUTREACH_MAX_PAGES = 5

// Stable list key prefix: mutations and tests address the cached list through this (LIVE-DATA-1).
export const OUTREACH_LIST_KEY = ['outreach-campaigns', 'list'] as const

// Pages through the list until the server's own last_page is reached (capped at
// OUTREACH_MAX_PAGES), so the truncation bug described above can't recur.
async function fetchAllCampaigns(signal?: AbortSignal): Promise<Campaign[]> {
  const all: Campaign[] = []
  for (let pageNo = 1; pageNo <= OUTREACH_MAX_PAGES; pageNo++) {
    const res = await listCampaigns({ per_page: OUTREACH_MAX_PER_PAGE, page: pageNo }, signal)
    all.push(...((res.rows as Campaign[]) ?? []))
    if (pageNo >= (res.lastPage ?? 1)) break
  }
  return all
}

// Loads the full campaign list in react-query (LIVE-DATA-1: refetches on focus/invalidate)
// and exposes add/patch/drop as cache edits for post-mutation sync.
export function useOutreachCampaigns() {
  const query = useQuery({
    queryKey: OUTREACH_LIST_KEY,
    queryFn: ({ signal }) => fetchAllCampaigns(signal),
  }, queryClient)

  // Cache-edit helpers used by the views after a mutation (row keys = the table's own keys).
  const edit = (fn: (rows: Campaign[]) => Campaign[]) =>
    queryClient.setQueryData<Campaign[]>(OUTREACH_LIST_KEY, (prev) => (prev ? fn(prev) : prev))
  const add   = (c: Campaign)                         => edit((p) => [c, ...p])
  const patch = (id: string, data: Partial<Campaign>) => edit((p) => p.map((c) => (c.id === id ? { ...c, ...data } : c)))
  const drop  = (id: string)                          => edit((p) => p.filter((c) => c.id !== id))
  const reload = () => { void query.refetch() }

  return { campaigns: query.data ?? EMPTY, loading: query.isLoading, error: query.isError, reload, add, patch, drop }
}

// Stable empty list so consumers' memo deps do not churn while loading.
const EMPTY: Campaign[] = []
