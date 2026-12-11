/**
 * TenantUsageKpiRow — the one component that renders the MARGEGEHEIM fields
 * (purchase/margin, superadmin-only screen): pins that they land in the AI
 * tile's note, and that missing values read as a dash, never a fabricated
 * € 0,00 (Opus round, TENANT-USAGE-POLISH-1).
 */
import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import TenantUsageKpiRow from './TenantUsageKpiRow'

// House pattern (see WorkflowHistoryView.test): mock BOTH react-i18next and
// @/i18n — importing the real @/i18n self-initialises i18next as a side effect.
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => {
      const vals = o ? Object.entries(o).filter(([kk]) => kk !== 'defaultValue').map(([, v]) => v) : []
      return vals.length ? `${k}:${vals.join('|')}` : k
    },
    i18n: { language: 'nl' },
  }),
}))
vi.mock('@/i18n', () => ({ LOCALE_BY_LANG: { nl: 'nl-NL', en: 'en-GB' } }))

describe('TenantUsageKpiRow', () => {
  it('renders purchase, sale and margin in the AI tile note', () => {
    render(<TenantUsageKpiRow loading={false} usage={{
      ai: { tokens: 13122, requests: 5 },
      billing: { ai: { purchase: 12.34, sale: 19.75, margin: 7.41 } },
      workflow_tokens: { total_module_runs: 1 },
      whatsapp: { business_numbers: 2 },
      planning: { processed_hours: 10 },
    }} />)
    const notes = document.body.textContent ?? ''
    expect(notes).toMatch(/12,34|12.34/)   // purchase in the AI note
    expect(notes).toMatch(/7,41|7.41/)     // margin in the AI note
    expect(notes).toMatch(/19,75|19.75/)   // sale as the tile value
  })

  it('renders the workflow KPI over_amount, the note and the resets_at caption', () => {
    render(<TenantUsageKpiRow loading={false} usage={{
      ai: { tokens: 100 },
      billing: { workflow: { runs: 620, allowance: 500, over: 120, over_amount: 60, tier: null, state: 'warn', credits: 620 }, resets_at: '2026-09-01T00:00:00Z' },
    }} />)
    // Tile value and note on their own elements, exact text
    expect(screen.getByText('€ 60,00')).toBeInTheDocument()
    expect(screen.getByText('usage.kpi.workflowBillableNote:120|620|500')).toBeInTheDocument()
    expect(document.body.textContent).toMatch(/01-09-2026/)
  })

  it('renders the workflow over-budget caption in danger ink next to the meter', () => {
    render(<TenantUsageKpiRow loading={false} usage={{
      ai: { tokens: 100 },
      billing: { workflow: { runs: 620, allowance: 500, over: 120, over_amount: 6 } },
    }} />)
    const over = screen.getByText(/billing\.usage\.plan\.overBudget/)
    expect(over).toHaveInlineStyle({ color: 'var(--color-danger-text)' })
    // The meter itself renders: 620 used against 500, so 0 remaining.
    expect(screen.getByText('billing.usage.plan.meterUsage:620|0')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/withinBudget/)
  })

  it('renders the AI over-budget caption with the formatted koios_tokens.over_amount', () => {
    render(<TenantUsageKpiRow loading={false} usage={{
      ai: { tokens: 100 },
      billing: { ai: { koios_tokens: { allowance: 1000, used: 1500, over: 500, over_amount: 12.5, state: 'blocked' } } },
    }} />)
    expect(screen.getByText(/billing\.usage\.plan\.overBudget.*12,50/)).toBeInTheDocument()
  })

  // A null allowance means NO budget, never a 0-budget meter painted over-budget.
  it('renders the honest no-budget caption when the allowance is null', () => {
    render(<TenantUsageKpiRow loading={false} usage={{
      ai: { tokens: 100 },
      billing: { workflow: { runs: 620, allowance: null, over: 0, over_amount: 0 }, ai: { koios_tokens: { allowance: null, used: 5 } } },
    }} />)
    expect(screen.getAllByText(/budgetStatus\.noBudget/).length).toBe(2)
    expect(document.body.textContent).not.toMatch(/billing\.usage\.plan\.overBudget/)
    // No meter at all without a budget, never a 0-budget bar.
    expect(screen.queryByText(/billing\.usage\.plan\.meterUsage/)).toBeNull()
  })

  it('renders the calm within-budget caption when over is 0', () => {
    render(<TenantUsageKpiRow loading={false} usage={{
      ai: { tokens: 100 },
      billing: { workflow: { runs: 200, allowance: 500, over: 0, over_amount: 0 } },
    }} />)
    expect(document.body.textContent).toMatch(/budgetStatus.withinBudget/)
    // The meter renders 200 used and 300 remaining of the 500 allowance.
    expect(screen.getByText('billing.usage.plan.meterUsage:200|300')).toBeInTheDocument()
  })

  it('renders a dash for missing money values, never a fabricated zero', () => {
    render(<TenantUsageKpiRow loading={false} usage={{ ai: { tokens: 100 } }} />)
    expect(screen.getAllByText('—').length).toBeGreaterThan(0)
    expect(document.body.textContent).not.toMatch(/€\s?0,00/)
  })

  // K-242 (02-09): the WhatsApp Tokens meter is retired — `by_channel` is
  // message-count INFO only now (no per-channel tokens/amount, no meter).
  it('renders the WhatsApp channel split as plain message counts, no tokens meter', () => {
    render(<TenantUsageKpiRow loading={false} usage={{
      ai: { tokens: 100 },
      whatsapp: { business_numbers: 2, by_channel: [
        { channel: 'wa_web', label: 'WhatsApp Web', messages: 250 },
        { channel: 'waba', label: 'WABA', messages: 40 },
      ] },
      billing: { workflow: { runs: 10, allowance: 500, over: 0, over_amount: 0 } },
    }} />)
    expect(screen.getByText(/WhatsApp Web: 250/)).toBeInTheDocument()
    expect(screen.getByText(/WABA: 40/)).toBeInTheDocument()
    expect(screen.queryByText(/waTokens|waProviderBilled/)).toBeNull()
  })
})
