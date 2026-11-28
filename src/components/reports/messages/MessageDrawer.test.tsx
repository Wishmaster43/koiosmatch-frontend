/**
 * MessageDrawer, WORKFLOW-NAME-RAW-SCREENS-FE-1: the workflow row of the drill-down shows the seeded workflow name in the
 * user language, the same text as the table cell it was opened from; a tenant-named workflow stays as typed.
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import i18n from '@/i18n'
import MessageDrawer from './MessageDrawer'
import type { MessageRow } from '@/types/reports'

const SEED_NL = i18n.t('common:lookupSeeds.workflowNames.vacancyLeadsCount')
const message = (over: Partial<MessageRow>): MessageRow => ({ id: 'm1', channel: 'email', status: 'sent', subject: 'Welkom', sent_at: '2026-07-01T10:00:00Z', ...over })

describe('MessageDrawer · seeded workflow name', () => {
  it('translates an English-stored seed name and keeps a tenant name raw', () => {
    const { unmount } = render(<MessageDrawer message={message({ workflow_name: 'Vacancy leads count' })} onClose={() => {}} />)
    expect(screen.getByText(SEED_NL)).toBeInTheDocument()
    expect(screen.queryByText('Vacancy leads count')).not.toBeInTheDocument()
    unmount()
    render(<MessageDrawer message={message({ workflow_name: 'Onze eigen flow' })} onClose={() => {}} />)
    expect(screen.getByText('Onze eigen flow')).toBeInTheDocument()
  })
})
