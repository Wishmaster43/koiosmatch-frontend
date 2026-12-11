/**
 * AdminSubscriptionCard pins (BILLING-FACTUUR-1): the d6629eb4 subscription
 * block renders in euros, the over-limit line appears ONLY above the included
 * user count, and an older BE without the block renders nothing.
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import i18n from '@/i18n'
import AdminSubscriptionCard from './AdminSubscriptionCard'

const sub = {
  package: 'pro', base_amount: 995.0,
  users: { included: 5, active: 8, extra: 3, extra_amount: 465.0 },
  addons: [{ key: 'plan', amount: 49.0 }],
  total_amount: 1509.0,
}

describe('AdminSubscriptionCard', () => {
  it('renders nothing without the subscription block (older BE)', () => {
    const { container } = render(<AdminSubscriptionCard subscription={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders the split in euros with the honest over-limit line', () => {
    render(<AdminSubscriptionCard subscription={sub} />)
    expect(screen.getByText(i18n.t('settings:usage.subscription.title'))).toBeInTheDocument()
    expect(screen.getByText('€ 995,00')).toBeInTheDocument()
    expect(screen.getByText(i18n.t('settings:usage.subscription.usersLine', { count: 8, active: '8', included: '5' }))).toBeInTheDocument()
    expect(screen.getByText('€ 465,00')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(i18n.t('settings:usage.subscription.overLimit', { count: 3, extra: '3' }))
    expect(screen.getByText('€ 1.509,00')).toBeInTheDocument()
  })

  // Add-on rows carry the modules screen's translated name; a key without a name stays readable as the raw key.
  it('names each add-on like the modules screen and keeps an unknown key raw', () => {
    render(<AdminSubscriptionCard subscription={{ ...sub, addons: [{ key: 'plan', amount: 49 }, { key: 'sm', amount: 175 }, { key: 'speech', amount: 10 }, { key: 'future_addon', amount: 5 }] }} />)
    expect(screen.getByText(i18n.t('settings:modules.addon.plan'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('settings:modules.addon.sm'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('settings:modules.addon.speech'))).toBeInTheDocument()
    expect(screen.getByText('future_addon')).toBeInTheDocument()
    expect(screen.queryByText('plan')).toBeNull()
    expect(screen.getByText('€ 175,00')).toBeInTheDocument()
  })

  it('names one active user and one user over the package in the singular (ICU plural, §5)', () => {
    const { unmount } = render(<AdminSubscriptionCard subscription={{ ...sub, users: { included: 5, active: 1, extra: 0, extra_amount: 0 } }} />)
    const usersOne = i18n.t('settings:usage.subscription.usersLine_one', { active: '1', included: '5' })
    expect(usersOne).not.toBe(i18n.t('settings:usage.subscription.usersLine_other', { active: '1', included: '5' }))
    expect(screen.getByText(usersOne)).toBeInTheDocument()
    unmount()
    render(<AdminSubscriptionCard subscription={{ ...sub, users: { included: 5, active: 6, extra: 1, extra_amount: 155.0 } }} />)
    const overOne = i18n.t('settings:usage.subscription.overLimit_one', { extra: '1' })
    expect(overOne).not.toBe(i18n.t('settings:usage.subscription.overLimit_other', { extra: '1' }))
    expect(screen.getByRole('status').textContent).toBe(overOne)
    expect(screen.getByText(i18n.t('settings:usage.subscription.usersLine_other', { active: '6', included: '5' }))).toBeInTheDocument()
  })

  it('shows no over-limit line when the tenant sits within its package', () => {
    render(<AdminSubscriptionCard subscription={{ ...sub, users: { included: 5, active: 4, extra: 0, extra_amount: 0 } }} />)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('renders both tier rows with labels and amounts when above 0', () => {
    render(<AdminSubscriptionCard subscription={{ ...sub, ai_tier_amount: 100, workflow_tier_amount: 50 }} />)
    expect(screen.getByText(i18n.t('settings:usage.subscription.aiTier'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('settings:usage.subscription.workflowTier'))).toBeInTheDocument()
    expect(screen.getByText('€ 100,00')).toBeInTheDocument()
    expect(screen.getByText('€ 50,00')).toBeInTheDocument()
  })

  it('omits the tier rows when their amount is 0', () => {
    render(<AdminSubscriptionCard subscription={{ ...sub, ai_tier_amount: 0, workflow_tier_amount: 0 }} />)
    expect(screen.queryByText(i18n.t('settings:usage.subscription.aiTier'))).toBeNull()
    expect(screen.queryByText(i18n.t('settings:usage.subscription.workflowTier'))).toBeNull()
  })
})
