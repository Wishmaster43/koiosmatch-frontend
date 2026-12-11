/**
 * AdminSubscriptionCard — BILLING-FACTUUR-1 final piece (superadmin): renders the
 * `subscription` block CMBE ships on GET /admin/tenants/{id}/usage (d6629eb4):
 * package + base price, the user split (included/active/extra + extra amount),
 * the PRIJSMODEL-C tier amounts (AI and workflow, own rows only when above 0),
 * add-on modules and the month total — amounts arrive in EUROS, rendered via
 * the house formatCurrency (never cents, GEEN-KOSTEN applies to the CHAT only;
 * this is the superadmin billing surface where money is the point). When the
 * tenant sits ABOVE its included users, an honest warning line says so (Danny's
 * spec: "a notice when a user is created outside the package").
 */
import { useTranslation } from 'react-i18next'
import { labelOrRaw } from '@/lib/labelOrRaw'
import { AlertTriangle } from 'lucide-react'
import { SectionTitle, BodyText, Caption, monoStyle } from '@/components/ui/typography'
import { useNumberFormat } from '@/lib/formatters'
import { card } from '../usageCardStyles'

export interface AdminSubscription {
  package?: string | null
  base_amount?: number | null
  users?: { included?: number; active?: number; extra?: number; extra_amount?: number } | null
  addons?: Array<{ key?: string; amount?: number }> | null
  ai_tier_amount?: number | null
  workflow_tier_amount?: number | null
  total_amount?: number | null
}

// One row: label left, euro amount right in Mono (tabular money column). The
// formatter comes from the caller's useNumberFormat() so it honours the active locale.
function MoneyRow({ label, amount, strong = false, formatCurrency }: { label: string; amount: number | null | undefined; strong?: boolean; formatCurrency: (n: number) => string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 0' }}>
      {strong ? <SectionTitle as="span">{label}</SectionTitle> : <BodyText as="span">{label}</BodyText>}
      {strong
        ? <SectionTitle as="span" style={monoStyle}>{amount != null ? formatCurrency(amount) : '—'}</SectionTitle>
        : <BodyText as="span" style={monoStyle}>{amount != null ? formatCurrency(amount) : '—'}</BodyText>}
    </div>
  )
}

// The superadmin subscription split; renders nothing without the block (older BE).
export default function AdminSubscriptionCard({ subscription }: { subscription?: AdminSubscription | null }) {
  const { t, i18n } = useTranslation('settings')
  // GETALLEN-1: bind the formatters to the active locale, never the raw module defaults.
  const { formatNumber, formatCurrency } = useNumberFormat()
  if (!subscription) return null
  const users = subscription.users ?? {}
  const overLimit = (users.extra ?? 0) > 0

  return (
    <div style={card}>
      <SectionTitle style={{ marginBottom: 4 }}>{t('usage.subscription.title')}</SectionTitle>
      {subscription.package && (
        <Caption style={{ display: 'block', marginBottom: 8, textTransform: 'capitalize' }}>{subscription.package}</Caption>
      )}
      <MoneyRow label={t('usage.subscription.base')} amount={subscription.base_amount} formatCurrency={formatCurrency} />
      {/* The user split: counts as plain text, the surcharge as money. `count` picks the singular or plural noun (§5 ICU); the figure shown stays the formatted one (GETALLEN-1). */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 0' }}>
        <BodyText as="span">
          {t('usage.subscription.usersLine', { count: users.active ?? 0, active: formatNumber(users.active ?? 0), included: formatNumber(users.included ?? 0) })}
        </BodyText>
        <BodyText as="span" style={monoStyle}>{(users.extra ?? 0) > 0 ? formatCurrency(users.extra_amount ?? 0) : '—'}</BodyText>
      </div>
      {overLimit && (
        // Honest over-limit signal: icon + text, warning INK twin (never the raw fill).
        <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 0 8px' }}>
          <AlertTriangle size={13} color="var(--color-warning-text)" aria-hidden="true" />
          <Caption style={{ color: 'var(--color-warning-text)' }}>
            {t('usage.subscription.overLimit', { count: users.extra ?? 0, extra: formatNumber(users.extra ?? 0) })}
          </Caption>
        </div>
      )}
      {/* Add-on names come from the modules screen's keys (one source per label); an unknown key stays raw. */}
      {(subscription.addons ?? []).map((a, i) => (
        <MoneyRow key={a.key ?? i} label={labelOrRaw(t, i18n, `modules.addon.${a.key}`, a.key ?? '—', 'settings')} amount={a.amount} formatCurrency={formatCurrency} />
      ))}
      {/* Tier prices are part of the total, so they get their own rows when above 0. */}
      {(subscription.ai_tier_amount ?? 0) > 0 && (
        <MoneyRow label={t('usage.subscription.aiTier')} amount={subscription.ai_tier_amount} formatCurrency={formatCurrency} />
      )}
      {(subscription.workflow_tier_amount ?? 0) > 0 && (
        <MoneyRow label={t('usage.subscription.workflowTier')} amount={subscription.workflow_tier_amount} formatCurrency={formatCurrency} />
      )}
      <div style={{ borderTop: '1px solid var(--border)', marginTop: 4 }}>
        <MoneyRow label={t('usage.subscription.total')} amount={subscription.total_amount} strong formatCurrency={formatCurrency} />
      </div>
    </div>
  )
}
