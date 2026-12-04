/**
 * ownerPatchFor: the row patch for an owner pick, carrying every key the table's
 * owner column reads (LIVE-DATA-1), so the old name never lingers until a refetch.
 */
import { initialsOf } from '@/lib/initials'

// Minimal user shape the owner picker holds.
interface OwnerUser { id: string | number; name: string; avatar_color?: string | null }

// Build the four-key owner patch from a picked user.
export const ownerPatchFor = (u: OwnerUser) => ({
  ownerId: u.id,
  owner: u.name,
  ownerInitials: initialsOf(u.name, '??'),
  ownerColor: u.avatar_color ?? null,
})
