/** KoiosPendingActionCard: the K-139 attribution caption on bulk tools and no raw ids on the card. */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import KoiosPendingActionCard from './KoiosPendingActionCard'
import { action } from './KoiosPendingActionCard.testKit'
import type { KoiosPendingAction } from './koiosTypes'

vi.mock('./koiosApi', () => ({ confirmPendingAction: vi.fn(), cancelPendingAction: vi.fn() }))
vi.mock('@/context/NavigationContext', () => ({ useNavigation: () => ({ openEntity: vi.fn() }) }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { name: 'Sara Jansen' } }) }))
vi.mock('@/lib/api', () => ({ default: { get: vi.fn().mockRejectedValue(new Error('offline')) }, unwrap: (r: { data: unknown }) => r.data }))
// Key echo with every scalar interpolation value, so actor, count and owner name stay visible.
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, opts?: Record<string, unknown>) => (opts ? `${k}|${Object.values(opts).filter((v) => typeof v !== 'object').join('|')}` : k),
    i18n: { exists: () => false },
  }),
}))
vi.mock('@/lib/formatters', () => ({ useNumberFormat: () => ({ formatNumber: (n: number) => String(n) }) }))

const ID = '3f2b8c1e-1111-4222-8333-444455556666'

function renderCard(a: KoiosPendingAction) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><KoiosPendingActionCard action={a} /></QueryClientProvider>)
}

describe('KoiosPendingActionCard bulk', () => {
  it('shows the logged-as caption with the user name for a bulk tool and no raw id', () => {
    const { container } = renderCard(action({
      tool: 'bulk_candidates',
      preview: [{ label: 'candidate_ids', text: JSON.stringify([ID]) }, { label: 'owner_id', text: ID }],
    }))
    expect(screen.getByTestId('koios-bulk-logged-as').textContent).toBe('koios.pendingAction.loggedAs|Sara Jansen-KoiosAI')
    expect(container.textContent).not.toContain(ID)
  })

  // The BE parks entity_ref.label = title, so the owner suffix sits on the title line.
  it('keeps an owner id out of the title line when the chip duplicates the title', () => {
    const title = 'Eigenaar wijzigen'
    const { container } = renderCard(action({
      tool: 'bulk_candidates',
      title,
      entity_ref: { type: 'tool', id: 'pa1', label: title },
      preview: [{ label: 'candidate_ids', text: JSON.stringify([ID]) }, { label: 'action', text: 'eigenaar' }, { label: 'owner_id', text: ID }],
    }))
    expect(container.textContent).not.toContain(ID)
    expect(container.textContent).not.toContain('koios.pendingAction.owner')
  })

  it('shows no caption for a non-bulk tool', () => {
    renderCard(action())
    expect(screen.queryByTestId('koios-bulk-logged-as')).toBeNull()
  })
})
