/**
 * TenantUsageKpiRow (TENANT-USAGE-POLISH-1) — the superadmin equivalent of the
 * tenant-facing usage/UsageKpiRow, mirroring its equal-footprint KpiCard strip
 * (§3A blueprint) but with the MARGEGEHEIM fields the tenant screen never shows:
 * AI purchase/sale/margin + tokens (billing.ai), Workflow runs + the EUR over the
 * allowance (billing.workflow.runs / allowance / over_amount), WhatsApp Business
 * numbers, processed planning hours.
 * All from the ALREADY-FETCHED GET /admin/tenants/{id}/usage response for the
 * selected month — no new request, no re-derivation.
 */
import { Sparkles, Workflow, MessageCircle, Clock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNumberFormat } from '@/lib/formatters'
import { useDateFormat } from '@/lib/datetime'
import KpiCard from '@/components/ui/KpiCard'
import { Caption, SectionTitle } from '@/components/ui/typography'
import { MeterBar } from './usage/SubscriptionCard'
import type { AdminTenantUsage } from '@/types/billingUsage'

interface Props {
  usage: AdminTenantUsage | null
  loading: boolean
}

// The superadmin usage KPI strip (AI margin, workflow tokens, WhatsApp numbers,
// planning hours) — all read off the already-fetched monthly usage response.
export default function TenantUsageKpiRow({ usage, loading }: Props) {
  const { t } = useTranslation('settings')
  const { formatNumber, formatCurrency } = useNumberFormat()
  const { formatDate } = useDateFormat()

  const aiPurchase = usage?.billing?.ai?.purchase
  const aiSale = usage?.billing?.ai?.sale
  const aiMargin = usage?.billing?.ai?.margin
  const aiTokens = usage?.ai?.tokens
  // PRIJSMODEL-C tier meters: workflow runs vs allowance, Koios AI tokens vs allowance.
  const workflow = usage?.billing?.workflow
  const workflowOverAmount = workflow?.over_amount
  const workflowRuns = workflow?.runs
  const workflowAllowance = workflow?.allowance
  const workflowOver = workflow?.over
  const aiMeter = usage?.billing?.ai?.koios_tokens
  // K-242 (02-09): the WhatsApp Tokens meter is retired — a wa_web message
  // now counts as a Workflow-token, so `usage.whatsapp` is message-count info only.
  const waChannels = usage?.whatsapp?.by_channel ?? []

  return (
    <div>
      {usage?.billing?.resets_at && (
        <Caption style={{ marginBottom: 6 }}>{t('billing.usage.plan.resetsOn', { date: formatDate(usage.billing.resets_at) })}</Caption>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, marginBottom: 18 }}>
      <KpiCard
        loading={loading}
        icon={Sparkles} iconBg="var(--color-primary-bg)" iconColor="var(--color-primary)"
        label={t('usage.kpi.aiLabel')}
        value={aiSale != null ? formatCurrency(aiSale) : '—'}
        note={t('usage.kpi.aiNote', {
          purchase: aiPurchase != null ? formatCurrency(aiPurchase) : '—',
          margin: aiMargin != null ? formatCurrency(aiMargin) : '—',
          tokens: formatNumber(aiTokens ?? 0),
        })}
      />
      <KpiCard
        loading={loading}
        icon={Workflow} iconBg="var(--color-primary-bg)" iconColor="var(--color-primary)"
        label={t('usage.kpi.workflowLabel')}
        value={workflowOverAmount != null ? formatCurrency(workflowOverAmount) : '—'}
        note={workflowOver != null ? t('usage.kpi.workflowBillableNote', {
          billable: formatNumber(workflowOver),
          credits: formatNumber(workflowRuns ?? 0),
          included: formatNumber(workflowAllowance ?? 0),
        }) : undefined}
      />
      <KpiCard
        loading={loading}
        icon={MessageCircle} iconBg="var(--color-primary-bg)" iconColor="var(--color-primary)"
        label={t('usage.kpi.whatsappLabel')}
        value={formatNumber(usage?.whatsapp?.business_numbers ?? 0)}
      />
      <KpiCard
        loading={loading}
        icon={Clock} iconBg="var(--color-primary-bg)" iconColor="var(--color-primary)"
        label={t('usage.kpi.planningLabel')}
        value={formatNumber(usage?.planning?.processed_hours ?? 0)}
      />
      </div>

      {/* Budget-status strips (workflow carries runs, AI carries used; both carry
          allowance/over/over_amount). Per meter: a real budget (>0)
          renders the MeterBar with an honest over/under caption; a 0/null
          allowance renders the no-budget caption - never a 0-budget danger meter. */}
      <SectionTitle style={{ marginBottom: 6 }}>{t('usage.kpi.budgetStatus.title')}</SectionTitle>
      <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', marginBottom: 18 }}>
        {[
          { key: 'workflow', label: t('usage.kpi.workflowLabel'), used: workflowRuns, budget: workflowAllowance, over: workflowOver, amount: workflowOverAmount },
          { key: 'ai', label: t('usage.kpi.aiMeterLabel'), used: aiMeter?.used, budget: aiMeter?.allowance, over: aiMeter?.over, amount: aiMeter?.over_amount },
        ].map(m => (
          <div key={m.key} style={{ width: 300 }}>
            {(m.budget ?? 0) > 0 ? (
              <>
                <MeterBar label={m.label} used={m.used} budget={m.budget ?? undefined} />
                {(m.over ?? 0) > 0 ? (
                  <Caption style={{ color: 'var(--color-danger-text)' }}>
                    {t('billing.usage.plan.overBudget', {
                      meter: m.label,
                      n: formatNumber(m.over ?? 0),
                      amount: formatCurrency(m.amount ?? 0),
                    })}
                  </Caption>
                ) : (
                  <Caption>{t('usage.kpi.budgetStatus.withinBudget')}</Caption>
                )}
              </>
            ) : (
              <Caption as="div">{m.label}: {t('usage.kpi.budgetStatus.noBudget')}</Caption>
            )}
          </div>
        ))}
      </div>
      {/* WhatsApp split (Danny: "Ik wil WA-Web en WABA zien") - wa_web is
          Koios-token-billed, waba/coexistence are provider-billed (contract). */}
      {waChannels.length > 0 && (
        <div style={{ marginBottom: 18 }}>
          <SectionTitle style={{ marginBottom: 6 }}>{t('usage.kpi.waSplitTitle')}</SectionTitle>
          {waChannels.map(ch => (
            <Caption as="div" key={ch.channel}>
              {(ch.label ?? ch.channel)}: {formatNumber(ch.messages ?? 0)} {t('usage.kpi.waMessages')}
            </Caption>
          ))}
        </div>
      )}
    </div>
  )
}
