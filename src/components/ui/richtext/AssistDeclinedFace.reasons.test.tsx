/**
 * AssistDeclinedFace — KOIOS-DECLINE-ENVELOPE-LOCALE-1: a refusal outside the six dedicated faces reads the
 * translated sentence of the shared koios.pendingAction.reasons table, by `code` or by a slug-shaped `reason`
 * (REFUSAL-CONVENTION-1); only a server sentence, or the forbidden text for an unknown slug without one, falls back.
 * Uses the real i18n instance (KEY-ECHO-TEST-1) so the asserted text is the key's own value, never a literal.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import i18n from '@/i18n'
import AssistDeclinedFace from './AssistDeclinedFace'

describe('AssistDeclinedFace — refusal slugs (KOIOS-DECLINE-ENVELOPE-LOCALE-1)', () => {
  it('translates a refusal slug carried as code through the shared reasons table, not the server sentence', () => {
    render(<AssistDeclinedFace code="customer_blocked" reason="Customer is blocked." onForceSend={vi.fn()} />)
    expect(screen.getByText(i18n.t('common:koios.pendingAction.reasons.customer_blocked'))).toBeInTheDocument()
    expect(screen.queryByText('Customer is blocked.')).toBeNull()
  })

  it('translates a slug carried in reason (REFUSAL-CONVENTION-1) when the item has no code', () => {
    render(<AssistDeclinedFace code={null} reason="task_not_found" onForceSend={vi.fn()} />)
    expect(screen.getByText(i18n.t('common:koios.pendingAction.reasons.task_not_found'))).toBeInTheDocument()
  })

  // The five field-carrying slugs show the server sentence as a detail line under the translated label.
  it('shows the server sentence as a detail line for validation_failed, next to the translated label', () => {
    render(<AssistDeclinedFace code="validation_failed" reason="The field title is required." onForceSend={vi.fn()} />)
    expect(screen.getByText(i18n.t('common:koios.pendingAction.reasons.validation_failed'))).toBeInTheDocument()
    expect(screen.getByText('The field title is required.')).toBeInTheDocument()
  })

  it('keeps a server sentence as the fallback, and the forbidden text for an unknown slug without one', () => {
    const { rerender } = render(<AssistDeclinedFace code="not_a_known_slug" reason="Own server sentence." onForceSend={vi.fn()} />)
    expect(screen.getByText('Own server sentence.')).toBeInTheDocument()
    rerender(<AssistDeclinedFace code="not_a_known_slug" onForceSend={vi.fn()} />)
    expect(screen.getByText(i18n.t('common:notesAssist.execute.forbidden'))).toBeInTheDocument()
  })
})
