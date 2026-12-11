/**
 * KoiosMessage — KOIOS-FEEDBACK-FE-1 coverage: the vote widget renders only
 * when the message carries a `prompt_log_id`, and never on the user's own
 * bubble or on a welcome/error/forbidden notice. KOIOS-CHAT-SIGNALS-FE-1 part (c):
 * search results are grouped by entity type with per-entity metadata.
 * Uses the real i18n instance (SCHERMWAARHEID-1 §5) so new-key fallback copy is what gets asserted.
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import i18n from '@/i18n'
import KoiosMessage from './KoiosMessage'
import type { KoiosChatMessage } from '@/types/koios'

const t = (key: string, opts?: Record<string, unknown>) => i18n.t(key, opts) as string
const upLabel = t('koios.feedback.up', { defaultValue: 'Nuttig' })

const reply = (over: Partial<KoiosChatMessage> = {}): KoiosChatMessage => ({
  role: 'assistant', answer: 'Hallo daar', ...over,
})

describe('KoiosMessage — feedback gate', () => {
  it('renders the feedback widget when the reply carries a prompt_log_id', () => {
    render(<KoiosMessage msg={reply({ prompt_log_id: 'pl-1' })} t={t} />)
    expect(screen.getByLabelText(upLabel)).toBeInTheDocument()
  })

  it('renders nothing when the reply carries no prompt_log_id', () => {
    render(<KoiosMessage msg={reply()} t={t} />)
    expect(screen.queryByLabelText(upLabel)).not.toBeInTheDocument()
  })

  it('never shows feedback on the user\'s own bubble', () => {
    render(<KoiosMessage msg={{ role: 'user', content: 'Hoi', prompt_log_id: 'pl-2' }} t={t} />)
    expect(screen.queryByLabelText(upLabel)).not.toBeInTheDocument()
  })

  it('never shows feedback on a notice message (e.g. forbidden)', () => {
    render(<KoiosMessage msg={reply({ kind: 'forbidden', prompt_log_id: 'pl-3' })} t={t} />)
    expect(screen.queryByLabelText(upLabel)).not.toBeInTheDocument()
  })
})

describe('KoiosMessage — search results grouping', () => {
  it('groups refs by entity type from a zoek_alles step', () => {
    const mockT = (key: string) => {
      const map: Record<string, string> = {
        'koios.results.group.candidates': 'Candidates',
        'koios.results.group.vacancies': 'Vacancies',
      }
      return map[key] || key
    }
    const msg: KoiosChatMessage = {
      role: 'assistant',
      answer: 'Found some results',
      steps: [
        {
          tool: 'zoek_alles',
          refs: [
            { type: 'candidate', id: 'c1', label: 'Ahmed Vos' },
            { type: 'candidate', id: 'c2', label: 'Maria García' },
            { type: 'vacancy', id: 'v1', label: 'Verpleegkundige' },
          ],
        },
      ],
    }
    render(<KoiosMessage msg={msg} t={mockT} />)
    // Both candidate and vacancy group labels should render with counts
    expect(screen.getByText('Kandidaten (2)')).toBeInTheDocument()
    expect(screen.getByText('Vacatures (1)')).toBeInTheDocument()
  })

  // KOIOS-EN-1 phase A: the tool id is now English (search_all) — canonicalToolId
  // still detects the step, so grouping keeps working unchanged.
  it('groups refs by entity type from a search_all step (English tool id)', () => {
    const mockT = (key: string) => {
      const map: Record<string, string> = {
        'koios.results.group.candidates': 'Candidates',
        'koios.results.group.vacancies': 'Vacancies',
      }
      return map[key] || key
    }
    const msg: KoiosChatMessage = {
      role: 'assistant',
      answer: 'Found some results',
      steps: [
        {
          tool: 'search_all',
          refs: [
            { type: 'candidate', id: 'c1', label: 'Ahmed Vos' },
            { type: 'vacancy', id: 'v1', label: 'Verpleegkundige' },
          ],
        },
      ],
    }
    render(<KoiosMessage msg={msg} t={mockT} />)
    expect(screen.getByText('Kandidaten (1)')).toBeInTheDocument()
    expect(screen.getByText('Vacatures (1)')).toBeInTheDocument()
  })

  // FIND-1: search_all's buckets widened past the original five — a contact/task/
  // location ref groups into its own labelled card, never dropped.
  it('groups contact/task/location refs into their own English buckets', () => {
    const msg: KoiosChatMessage = {
      role: 'assistant',
      answer: 'Found some results',
      steps: [
        {
          tool: 'search_all',
          refs: [
            { type: 'contact', id: 'ct1', label: 'Fleur Smit', parent: { type: 'customer', id: 'cu1' } },
            { type: 'task', id: 'tk1', label: 'Bellen' },
            { type: 'location', id: 'lo1', label: 'Vestiging Zuid', parent: { type: 'customer', id: 'cu1' } },
          ],
        },
      ],
    }
    render(<KoiosMessage msg={msg} t={t} />)
    expect(screen.getByText(`${t('koios:results.group.contacts')} (1)`)).toBeInTheDocument()
    expect(screen.getByText(`${t('koios:results.group.tasks')} (1)`)).toBeInTheDocument()
    expect(screen.getByText(`${t('koios:results.group.locations')} (1)`)).toBeInTheDocument()
  })

  // FIND-1: a Dutch dual-key bucket (contactpersonen/taken/locaties, phase-B window)
  // groups identically to the English key.
  it('groups Dutch dual-key buckets the same as English ones', () => {
    const msg: KoiosChatMessage = {
      role: 'assistant',
      answer: 'Found some results',
      steps: [
        {
          tool: 'search_all',
          result: { 'contactpersonen': { count: 1 } },
          refs: [{ type: 'contact', id: 'ct1', label: 'Fleur Smit', parent: { type: 'customer', id: 'cu1' } }],
        } as unknown as Record<string, unknown>,
      ],
    }
    render(<KoiosMessage msg={msg} t={t} />)
    expect(screen.getByText(`${t('koios:results.group.contacts')} (1)`)).toBeInTheDocument()
  })

  // FIND-1: a bucket type this FE has never mapped keeps its own group instead
  // of being silently dropped — renders headless (no heading).
  it('keeps an unknown bucket type as its own headless group', () => {
    const msg: KoiosChatMessage = {
      role: 'assistant',
      answer: 'Found some results',
      steps: [
        { tool: 'search_all', refs: [{ type: 'reference', id: 'rf1', label: 'Some reference' }] },
      ],
    }
    render(<KoiosMessage msg={msg} t={t} />)
    expect(screen.getByText('Some reference')).toBeInTheDocument()
    expect(screen.queryByText('reference (1)')).not.toBeInTheDocument()
  })
})

// KOIOS-TOOL-RESULT-KEYS-1/-2: the result keys are English-only. The English payload renders the skipped line; the
// pre-rename `resultaten`/`overgeslagen` payload and a `reden`-keyed skip render no reason line at all.
describe('KoiosMessage — legacy result key alias', () => {
  const refs = [{ type: 'candidate', id: 'c1', label: 'Ahmed Vos' }]
  const build = (step: Record<string, unknown>): KoiosChatMessage => ({
    role: 'assistant', answer: 'Found', steps: [{ tool: 'search_all', refs, ...step } as unknown as Record<string, unknown>],
  } as unknown as KoiosChatMessage)

  // The legacy keys are quoted: they are fixtures of the pre-KOIOS-EN-1 payload, not identifiers of ours.
  it('renders the skipped line for the English payload only, never for the Dutch-keyed shapes', () => {
    const english = render(<KoiosMessage msg={build({ result: { candidates: { count: 1 }, tasks: { skipped: true, reason: 'no permission' } } })} t={t} />)
    expect(english.container.textContent).toContain('no permission')
    english.unmount()
    const legacy = render(<KoiosMessage msg={build({ 'resultaten': { candidates: { count: 1 }, tasks: { 'overgeslagen': true, reason: 'no permission' } } })} t={t} />)
    expect(legacy.container.textContent).not.toContain('no permission')
    legacy.unmount()
    const dutchReason = render(<KoiosMessage msg={build({ result: { candidates: { count: 1 }, tasks: { skipped: true, 'reden': 'no permission' } } })} t={t} />)
    expect(dutchReason.container.textContent).not.toContain('no permission')
  })
})

describe('KoiosMessage — refs without a search_all step', () => {
  it('groups vacancy refs under the vacancy heading, not the candidate one', () => {
    const msg: KoiosChatMessage = {
      role: 'assistant', answer: 'Found',
      steps: [{ tool: 'search_vacancies', refs: [{ type: 'vacancy', id: 'v1', label: 'Magazijnmedewerker' }] }],
    }
    render(<KoiosMessage msg={msg} t={t} />)
    expect(screen.getByText(`${t('koios:results.group.vacancies')} (1)`)).toBeInTheDocument()
    expect(screen.queryByText(`${t('koios:results.group.candidates')} (1)`)).not.toBeInTheDocument()
  })

  it('renders a mixed candidate and task message as two groups with their own headings', () => {
    const msg: KoiosChatMessage = {
      role: 'assistant', answer: 'Done',
      steps: [
        { tool: 'search_candidates', refs: [{ type: 'candidate', id: 'c1', label: 'Ahmed Vos' }] },
        { tool: 'create_task', refs: [{ type: 'task', id: 'tk1', label: 'Bellen' }] },
      ],
    }
    render(<KoiosMessage msg={msg} t={t} />)
    expect(screen.getByText(`${t('koios:results.group.candidates')} (1)`)).toBeInTheDocument()
    expect(screen.getByText(`${t('koios:results.group.tasks')} (1)`)).toBeInTheDocument()
  })

  it('renders child refs of an unmapped type headless, never under the candidate heading', () => {
    const msg: KoiosChatMessage = {
      role: 'assistant', answer: 'Found',
      steps: [{ tool: 'search_notes', refs: [{ type: 'note', id: 'n1', label: 'Call note', parent: { type: 'candidate', id: 'c1' } }] }],
    }
    render(<KoiosMessage msg={msg} t={t} />)
    expect(screen.getByText('Call note')).toBeInTheDocument()
    expect(screen.queryByText(`${t('koios:results.group.candidates')} (1)`)).not.toBeInTheDocument()
    expect(screen.queryByText('note (1)')).not.toBeInTheDocument()
  })
})
