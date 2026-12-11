/** BulkLoggedAsCaption: tells the user a bulk Koios change is logged as "<name>-KoiosAI" (K-139). */
import { useTranslation } from 'react-i18next'
import { Caption } from '@/components/ui/typography'
import { useAuth } from '@/context/AuthContext'

// The attribution caption under a bulk proposal's preview rows.
export function BulkLoggedAsCaption() {
  const { t } = useTranslation('common')
  const auth = useAuth()
  // The BE composes the same label from the causer's full name (LogsEntityActivity).
  const actor = `${auth?.user?.name ?? ''}-KoiosAI`
  return <Caption as="p" data-testid="koios-bulk-logged-as">{t('koios.pendingAction.loggedAs', { actor })}</Caption>
}
