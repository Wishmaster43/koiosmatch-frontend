/**
 * SmLastSyncStamp.test: the far-right stamp on the Shiftmanager report headers renders the
 * connection's last sync moment as DD-MM-YYYY HH:mm through the real i18n key (KEY-ECHO,
 * DATUM-1) and renders nothing while no sync has run.
 */
import { render, screen, cleanup } from '@testing-library/react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import i18n from '@/i18n'
import SmLastSyncStamp from './SmLastSyncStamp'
import { useSmLastSync } from './useSmLastSync'

vi.mock('./useSmLastSync', () => ({ useSmLastSync: vi.fn() }))

// The key's own text with its {{date}} slot turned into a DD-MM-YYYY HH:mm pattern.
const expectedPattern = () => {
  const template = i18n.t('reportHeader.lastSync', { ns: 'shiftmanager', date: '__DATE__' })
  const escaped = template.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp('^' + escaped.replace('__DATE__', '\\d{2}-\\d{2}-\\d{4} \\d{2}:\\d{2}') + '$')
}

afterEach(() => { cleanup(); vi.mocked(useSmLastSync).mockReset() })

describe('SmLastSyncStamp', () => {
  it('renders the last sync moment as DD-MM-YYYY HH:mm, pushed to the far right of the row', () => {
    vi.mocked(useSmLastSync).mockReturnValue('2026-12-03T15:32:11.000Z')
    render(<SmLastSyncStamp />)
    const stamp = screen.getByTestId('sm-last-sync')
    expect(stamp.textContent ?? '').toMatch(expectedPattern())
    expect(stamp.textContent).not.toMatch(/2026-12-03|\d{2}\/\d{2}\//)
    expect(stamp).toHaveStyle({ marginLeft: 'auto' })
  })

  it('renders nothing while no sync has run', () => {
    vi.mocked(useSmLastSync).mockReturnValue(null)
    const { container } = render(<SmLastSyncStamp />)
    expect(container).toBeEmptyDOMElement()
  })
})
