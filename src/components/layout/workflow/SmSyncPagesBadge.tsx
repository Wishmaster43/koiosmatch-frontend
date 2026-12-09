/**
 * SmSyncPagesBadge — "n of m pages" for a paged Shiftmanager sync step, shown above the
 * output tree in the step's execution tab (SM-SYNC-PAGES-1; Danny 04-12 on the shifts sync:
 * he must SEE that every page of the date range was fetched). The node ring already turns on
 * the same page progress (RING-SPIN-1); this badge names the numbers. Complete reads in the
 * success tone, a run still paging in the primary tone; the numbers go through the i18n
 * plural key (GETALLEN-1: never a hand-built "n/m").
 */
import { useTranslation } from 'react-i18next'
import SoftChip from '@/components/ui/SoftChip'
import { GroupLabel } from '@/components/ui/typography'
import type { SmSyncProgress } from './readSmSyncProgress'

// Title + tinted page counter; the caller renders it only for a positive page total (readSmSyncProgress).
export default function SmSyncPagesBadge({ progress }: { progress: SmSyncProgress }) {
  const { t } = useTranslation('workflows')
  const complete = progress.pages_done >= progress.pages_total
  return (
    <div data-testid="sm-sync-pages" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
      <GroupLabel>{t('smSync.title')}</GroupLabel>
      <SoftChip
        label={t('smSync.pages', { count: progress.pages_total, done: progress.pages_done, total: progress.pages_total })}
        color={complete ? 'var(--color-success)' : 'var(--color-primary)'}
        round
      />
    </div>
  )
}
