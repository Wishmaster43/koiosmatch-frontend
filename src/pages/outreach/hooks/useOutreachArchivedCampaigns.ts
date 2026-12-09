/**
 * useOutreachArchivedCampaigns — lazily fetches the soft-deleted campaigns
 * (archived + pending-erase/trash) once either quick view is opened, and
 * exposes a lifecycle reader plus a manual refetch bump for post-mutation
 * refresh. Extracted from OutreachPage.tsx (§0.3 size split).
 *
 * OUTREACH-TRASHED-1 (fixed, measured): the backend takes `?archived=1` as a
 * true onlyTrashed filter (mirrors tasks), so the archived list comes
 * straight from the server — no client-side subtraction against the active ids.
 */
import { useQuery } from '@tanstack/react-query'
import { queryClient as appQueryClient } from '@/lib/queryClient'
import { listCampaigns } from '../data/outreachApi'
import type { Campaign } from './useOutreachCampaigns'

// LIVE-DATA-1: stable key of the soft-deleted campaign list (archived and trash views).
export const OUTREACH_ARCHIVED_KEY = ['outreach-campaigns', 'archived'] as const
const EMPTY: Campaign[] = []

// Fetches the soft-deleted campaigns while either the archived or trash view
// is open; `refetchArchived()` refetches after a mark/unmark elsewhere (TRASH-OVERAL-2).
export function useOutreachArchivedCampaigns(showArchived: boolean, showTrash: boolean) {
  const key = [...OUTREACH_ARCHIVED_KEY, showTrash]
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => ((await listCampaigns({ archived: 1 }, signal)).rows as Campaign[]) ?? EMPTY,
    enabled: showArchived || showTrash,
  }, appQueryClient)
  const archivedRaw = query.data ?? EMPTY
  const archLoading = query.isFetching && (showArchived || showTrash)
  const archError = query.isError

  // Soft-deleted rows, exactly as the server returned them (each already carries
  // `archived`/`deleted_at`/`lifecycle` from OutreachCampaignResource). Tolerant
  // lifecycle read for payloads that predate the field (TRASH-OVERAL-2).
  const lifecycleOf = (c?: Campaign) => c?.lifecycle ?? (c?.deleted_at || c?.archived ? 'archived' : 'active')

  // Enkelstuks-sweep restore (BE 9170e40): drop the restored row from the
  // archived list optimistically, instead of waiting on a full refetch.
  const removeArchived = (id: string) => appQueryClient.setQueryData<Campaign[]>(key, (prev) => (prev ?? EMPTY).filter((c) => c.id !== id))

  return {
    archived: archivedRaw, archLoading, archError, lifecycleOf,
    refetchArchived: () => { void query.refetch() },
    removeArchived,
  }
}
