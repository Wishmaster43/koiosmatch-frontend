/**
 * SmSyncPagesBadge.test — the badge renders the real plural key with both numbers (KEY-ECHO-TEST-1)
 * and switches to the success tone once every page is in (SM-SYNC-PAGES-1).
 */
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import i18n from '@/i18n'
import SmSyncPagesBadge from './SmSyncPagesBadge'

describe('SmSyncPagesBadge', () => {
  it('names the fetched and total pages through the plural key while paging, in the primary tone', () => {
    render(<SmSyncPagesBadge progress={{ pages_done: 3, pages_total: 37, chunk: 1 }} />)
    const expected = i18n.t('smSync.pages', { ns: 'workflows', count: 37, done: 3, total: 37 })
    expect(expected).toContain('3')
    expect(expected).toContain('37')
    expect(screen.getByText(expected)).toBeInTheDocument()
    expect(screen.getByText(i18n.t('smSync.title', { ns: 'workflows' }))).toBeInTheDocument()
    expect(screen.getByText(expected).getAttribute('style') ?? '').toContain('--color-primary')
  })

  it('reads in the success tone once done reaches total, and uses the singular form for one page', () => {
    render(<SmSyncPagesBadge progress={{ pages_done: 1, pages_total: 1, chunk: null }} />)
    const expected = i18n.t('smSync.pages', { ns: 'workflows', count: 1, done: 1, total: 1 })
    expect(expected).not.toBe(i18n.t('smSync.pages', { ns: 'workflows', count: 2, done: 1, total: 1 }))
    expect(screen.getByText(expected).getAttribute('style') ?? '').toContain('--color-success')
  })
})
