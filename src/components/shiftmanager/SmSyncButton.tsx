/**
 * SmSyncButton (SYNC-1) — the manual "Sync" action next to "Laatste sync" on the SM
 * dashboard charts. One active Shiftmanager connection syncs immediately; several open
 * a small SelectMenu picker first (never guesses which account — same rule as the
 * workflow sm_* modules' own connection_id field). SM-MANUAL-SYNC-GATE-1: the control renders
 * for a super admin, or for a bureau user whose tenant has module sm AND who holds koios.use,
 * workflows.run and reports.view; otherwise nothing. A server cooldown (next_allowed_at)
 * disables it with a caption. The backend re-checks everything regardless (§7).
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshCw, Check, AlertTriangle, Clock } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useDateFormat } from '@/lib/datetime'
import SelectMenu from '@/components/ui/SelectMenu'
import Button from '@/components/ui/Button'
import { Caption } from '@/components/ui/typography'
import { useSmConnections } from './useSmConnections'
import { useSmSync } from './useSmSync'
import { useSmSyncSource } from './useSmLastSync'
import { useCooldownUntil } from './useCooldownUntil'

// Gate wrapper: a user without the rights renders nothing and fires no request (§8 minimisation).
export default function SmSyncButton() {
  const auth = useAuth()
  const allowed = (auth?.isSuperAdmin?.() ?? false)
    || !!(auth?.hasModule?.('sm') && auth?.hasPermission?.('koios.use') && auth?.hasPermission?.('workflows.run') && auth?.hasPermission?.('reports.view'))
  if (!allowed) return null
  return <SmSyncControl />
}

// The manual Shiftmanager sync action (see file docblock above): syncs immediately
// with one connection, or opens a picker first with several — never a silent guess.
function SmSyncControl() {
  const { t } = useTranslation('shiftmanager')
  const { connections, loading: loadingConnections } = useSmConnections()
  const { syncing, awaitingSnapshot, result, sync } = useSmSync()
  const { formatDateTime } = useDateFormat()
  // Server-side cooldown between manual syncs: disables the button until next_allowed_at passes.
  const source = useSmSyncSource()
  const coolingDown = useCooldownUntil(source?.next_allowed_at)
  // The picker only replaces the button once it's actually needed (2+ connections) —
  // a single connection never shows a dropdown, it just fires straight away.
  const [picking, setPicking] = useState(false)

  const noConnection = !loadingConnections && connections.length === 0
  // N007-POINT3-FIX-1: stays blocked while the queued snapshot has not landed yet,
  // so a second click right after a successful queue does not re-fire the sync.
  const blocked = syncing || awaitingSnapshot || noConnection || loadingConnections || coolingDown

  // Entry point: one connection syncs immediately, several open the picker instead.
  const handleClick = () => {
    if (blocked) return
    if (connections.length === 1) { sync(connections[0].value); return }
    setPicking(true)
  }

  const title = noConnection ? t('charts.sync.noConnection') : undefined

  // Caption carries the 11px identity; only layout and the -text ink twin are set per result kind.
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      {picking ? (
        <SelectMenu
          value={null}
          options={connections}
          onChange={(id) => { setPicking(false); sync(id) }}
          placeholder={t('charts.sync.choose')}
          menuWidth={220}
        />
      ) : (
        <Button type="button" variant="secondary" onClick={handleClick} disabled={blocked} title={title}
          style={{ gap: 5, padding: '0 10px' }}>
          <RefreshCw size={11} className={syncing ? 'animate-spin' : ''} />
          {syncing ? t('charts.sync.busy')
            : awaitingSnapshot ? t('charts.sync.awaiting')
            : t('charts.sync.button')}
        </Button>
      )}
      {coolingDown && !syncing ? (
        <Caption style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--color-warning-text)' }}>
          <Clock size={11} />
          {t('charts.sync.cooldownUntil', { time: formatDateTime(source?.next_allowed_at) })}
        </Caption>
      ) : result && !syncing && (
        <Caption style={{
          display: 'inline-flex', alignItems: 'center', gap: 4,
          color: result.kind === 'queued' ? 'var(--color-info-text)'
            : result.kind === 'throttled' || result.kind === 'cooldown' ? 'var(--color-warning-text)' : 'var(--color-danger-text)',
        }}>
          {result.kind === 'queued' ? <Check size={11} /> : result.kind === 'throttled' || result.kind === 'cooldown' ? <Clock size={11} /> : <AlertTriangle size={11} />}
          {result.kind === 'queued' ? t('charts.sync.started')
            : result.kind === 'throttled' ? t('charts.sync.tooManyRequests', { secs: result.retryAfter })
            : result.kind === 'cooldown' ? t('charts.sync.cooldownHit', { time: formatDateTime(result.nextAllowedAt) })
            : t(result.reason === 'unknownConnection' ? 'charts.sync.unknownConnection' : 'charts.sync.failed')}
        </Caption>
      )}
    </div>
  )
}
