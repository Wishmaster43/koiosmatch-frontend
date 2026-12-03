/**
 * SmLastSyncStamp: the connection's last Shiftmanager sync moment at the far right of a
 * Shiftmanager report header row (Danny 03-12, after running the candidate-sync workflow:
 * he wants the date and time of the last sync on the report's title row). Reads the
 * PlanningConnection stamp through useSmLastSync (the dashboard's sync_sources); that stamp
 * is per CONNECTION and every sync kind (candidates, customers, shifts) refreshes it
 * (BE SyncSmCandidates.php:169), so the label names the system, never one sync kind.
 * Renders nothing while no sync has run: empty, never a placeholder sentence.
 */
import { useTranslation } from 'react-i18next'
import { Caption } from '@/components/ui/typography'
import { useDateFormat } from '@/lib/datetime'
import { useSmLastSync } from './useSmLastSync'

// Far-right caption with the last sync moment as DD-MM-YYYY HH:mm (DATUM-1); null stamp = nothing.
export default function SmLastSyncStamp() {
  const { t } = useTranslation('shiftmanager')
  const { formatDateTime } = useDateFormat()
  const lastSync = useSmLastSync()
  if (!lastSync) return null
  return (
    <Caption as="p" data-testid="sm-last-sync" style={{ marginLeft: 'auto', flexShrink: 0 }}>
      {t('reportHeader.lastSync', { date: formatDateTime(lastSync) })}
    </Caption>
  )
}
