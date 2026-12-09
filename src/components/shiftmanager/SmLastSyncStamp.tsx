/**
 * SmLastSyncStamp: the last Shiftmanager sync moment at the far right of a Shiftmanager
 * report header row (Danny 03-12, after running the candidate-sync workflow: he wants the
 * date and time of the last sync on the report's title row). SM-SYNC-KIND-STAMP-1: every
 * header names the sync KIND its data comes from (candidates, customers, shifts) and shows
 * that kind's own stamp from sync_sources.last_synced_by_kind; while the server does not send
 * the per-kind map yet, the connection stamp shows under the generic label (never a wrong kind).
 * Renders nothing while no sync has run: empty, never a placeholder sentence.
 */
import { useTranslation } from 'react-i18next'
import { Caption } from '@/components/ui/typography'
import { useDateFormat } from '@/lib/datetime'
import type { SmSyncKind } from '@/types/dashboard'
import { useSmKindStamp } from './useSmLastSync'

// Far-right caption with the kind's last sync moment as DD-MM-YYYY HH:mm (DATUM-1); null stamp = nothing.
export default function SmLastSyncStamp({ kind }: { kind: SmSyncKind }) {
  const { t } = useTranslation('shiftmanager')
  const { formatDateTime } = useDateFormat()
  const { at, perKind } = useSmKindStamp(kind)
  if (!at) return null
  return (
    <Caption as="p" data-testid="sm-last-sync" style={{ marginLeft: 'auto', flexShrink: 0 }}>
      {perKind
        ? t(`reportHeader.lastSyncKind.${kind}`, { date: formatDateTime(at) })
        : t('reportHeader.lastSync', { date: formatDateTime(at) })}
    </Caption>
  )
}
