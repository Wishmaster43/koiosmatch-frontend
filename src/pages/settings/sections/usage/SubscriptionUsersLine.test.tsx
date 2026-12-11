/**
 * SubscriptionUsersLine (TASK D) — line + extra + no-extra, real i18n instance.
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import i18n from '@/i18n'
import SubscriptionUsersLine from './SubscriptionUsersLine'

const t = (key: string, opts?: Record<string, unknown>) => i18n.t(key, { ns: 'settings', ...opts })

describe('SubscriptionUsersLine', () => {
  it('renders the users line', () => {
    render(<SubscriptionUsersLine users={{ included: 5, active: 5, extra: 0, extra_amount: 0 }} />)
    expect(screen.getByText(t('billing.usage.plan.users.line', { count: 5, active: '5', included: '5' }))).toBeInTheDocument()
  })

  it('renders the extra line when extra>0', () => {
    render(<SubscriptionUsersLine users={{ included: 5, active: 7, extra: 2, extra_amount: 9.5 }} />)
    expect(screen.getByText(t('billing.usage.plan.users.line', { count: 7, active: '7', included: '5' }))).toBeInTheDocument()
    expect(screen.getByText(/9,50/)).toBeInTheDocument()
  })

  it('names one active user in the singular and more in the plural (ICU plural, §5)', () => {
    const { unmount } = render(<SubscriptionUsersLine users={{ included: 5, active: 1, extra: 0, extra_amount: 0 }} />)
    const one = t('billing.usage.plan.users.line_one', { active: '1', included: '5' })
    expect(one).not.toBe(t('billing.usage.plan.users.line_other', { active: '1', included: '5' }))
    expect(screen.getByText(one)).toBeInTheDocument()
    unmount()
    render(<SubscriptionUsersLine users={{ included: 5, active: 2, extra: 0, extra_amount: 0 }} />)
    expect(screen.getByText(t('billing.usage.plan.users.line_other', { active: '2', included: '5' }))).toBeInTheDocument()
  })

  it('renders no extra line when extra is 0', () => {
    render(<SubscriptionUsersLine users={{ included: 5, active: 5, extra: 0, extra_amount: 0 }} />)
    expect(screen.queryByText(t('billing.usage.plan.users.extra', { extra: '0', amount: '€ 0,00' }))).toBeNull()
  })

  it('renders nothing when users is absent', () => {
    const { container } = render(<SubscriptionUsersLine users={undefined} />)
    expect(container.firstChild).toBeNull()
  })
})
