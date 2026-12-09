/**
 * SmReportHeader.test — the title always renders; the divider + meta children
 * show only once loading is false, and the loading spinner shows only while
 * loading is true. SmKpiGrid just needs to render its children.
 */
import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import i18n from '@/i18n'
import { SmReportHeader, SmKpiGrid } from './SmReportHeader'

// The connection stamp is a mocked hook here: the header test proves placement, SmLastSyncStamp.test the format.
vi.mock('@/components/shiftmanager/useSmLastSync', () => ({ useSmLastSync: () => '2026-12-03T15:32:11.000Z', useSmKindStamp: () => ({ at: '2026-12-03T15:32:11.000Z', perKind: false }) }))

describe('SmReportHeader', () => {
  it('shows the title and meta children, no spinner, once loading is false', () => {
    const { container } = render(
      <SmReportHeader title="Departments" loading={false}>
        <span data-testid="meta">42 total</span>
      </SmReportHeader>
    )
    expect(screen.getByText('Departments')).toBeInTheDocument()
    expect(screen.getByTestId('meta')).toBeInTheDocument()
    expect(container.querySelector('.animate-spin')).not.toBeInTheDocument()
  })

  it('hides the meta children and shows the spinner while loading', () => {
    const { container } = render(
      <SmReportHeader title="Departments" loading={true}>
        <span data-testid="meta">42 total</span>
      </SmReportHeader>
    )
    expect(screen.getByText('Departments')).toBeInTheDocument()
    expect(screen.queryByTestId('meta')).not.toBeInTheDocument()
    expect(container.querySelector('.animate-spin')).toBeInTheDocument()
  })

  it('carries the last-sync stamp at the far right of the row, loading or not (SM-REPORT-LASTSYNC-1)', () => {
    const template = i18n.t('reportHeader.lastSync', { ns: 'shiftmanager', date: '__DATE__' })
    const pattern = new RegExp('^' + template.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('__DATE__', '\\d{2}-\\d{2}-\\d{4} \\d{2}:\\d{2}') + '$')
    const { rerender } = render(<SmReportHeader title="Departments" loading={false}><span>meta</span></SmReportHeader>)
    const stamp = screen.getByTestId('sm-last-sync')
    expect(stamp.textContent ?? '').toMatch(pattern)
    expect(stamp).toHaveStyle({ marginLeft: 'auto' })
    expect(stamp.parentElement).toBe(screen.getByText('Departments').parentElement)
    rerender(<SmReportHeader title="Departments" loading={true}><span>meta</span></SmReportHeader>)
    expect(screen.getByTestId('sm-last-sync')).toBeInTheDocument()
  })
})

describe('SmKpiGrid', () => {
  it('renders its children in a 4-column grid', () => {
    const { container } = render(
      <SmKpiGrid>
        <span>A</span>
        <span>B</span>
      </SmKpiGrid>
    )
    expect(screen.getByText('A')).toBeInTheDocument()
    expect(screen.getByText('B')).toBeInTheDocument()
    const grid = container.firstElementChild as HTMLElement
    expect(grid.style.gridTemplateColumns).toBe('repeat(4, 1fr)')
  })
})
