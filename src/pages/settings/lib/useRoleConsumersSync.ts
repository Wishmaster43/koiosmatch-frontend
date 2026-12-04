import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/context/AuthContext'

// LIVE-DATA-1 rule 3: after a role or permission write, the ['roles'] consumers (assignable roles, matching
// settings, branch templates) refetch and the current user reloads so the sidebar/permission gates follow at
// once. Unconditional refresh: the settings screens do not know the current user's role id.
export function useRoleConsumersSync(): () => void {
  const auth = useAuth()
  const queryClient = useQueryClient()
  const refreshUser = auth?.refreshUser
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['roles'] })
    void refreshUser?.()
  }, [queryClient, refreshUser])
}
