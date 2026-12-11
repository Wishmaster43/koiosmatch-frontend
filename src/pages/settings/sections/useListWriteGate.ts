import { useAuth } from '@/context/AuthContext'

// Default right a settings list needs for its write routes (permission:settings.update on the BE).
export const DEFAULT_LIST_WRITE_PERMISSION = 'settings.update'

// Whether the signed-in user may change a settings list; UX only, the backend re-checks every write.
// Without an auth provider (isolated renders) nothing is gated, the app shell always mounts one.
export function useListWriteGate(writePermission: string = DEFAULT_LIST_WRITE_PERMISSION): { canWrite: boolean } {
  const auth = useAuth()
  return { canWrite: auth ? auth.hasPermission(writePermission) : true }
}
