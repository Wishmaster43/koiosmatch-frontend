/**
 * SmLastSyncStamp.test: the far-right stamp on the Shiftmanager report headers renders the
 * named kind's last sync moment as DD-MM-YYYY HH:mm through the real i18n key (KEY-ECHO,
 * DATUM-1), falls back to the connection label while the server sends no per-kind map, and
 * renders nothing while no sync has run (SM-SYNC-KIND-STAMP-1).
 */
import { render, screen, cleanup } from '@testing-library/react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import i18n from '@/i18n'
import SmLastSyncStamp from './SmLastSyncStamp'
import { useSmKindStamp } from './useSmLastSync'

vi.mock('./useSmLastSync', () => ({ useSmKindStamp: vi.fn() }))

// The key's own text with its {{date}} slot turned into a DD-MM-YYYY HH:mm pattern.
const expectedPattern = (key: string) => {
  const template = i18n.t(key, { ns: 'shiftmanager', date: '__DATE__' })
  const escaped = template.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp('^' + escaped.replace('__DATE__', '\\d{2}-\\d{2}-\\d{4} \\d{2}:\\d{2}') + '$')
}

afterEach(() => { cleanup(); vi.mocked(useSmKindStamp).mockReset() })

describe('SmLastSyncStamp', () => {
  it('renders the kind\'s own stamp under the per-kind label as DD-MM-YYYY HH:mm, pushed to the far right', () => {
    vi.mocked(useSmKindStamp).mockReturnValue({ at: '2026-12-03T15:32:11.000Z', perKind: true })
    render(<SmLastSyncStamp kind="candidates" />)
    expect(vi.mocked(useSmKindStamp)).toHaveBeenCalledWith('candidates')
    const stamp = screen.getByTestId('sm-last-sync')
    expect(stamp.textContent ?? '').toMatch(expectedPattern('reportHeader.lastSyncKind.candidates'))
    expect(stamp.textContent).not.toMatch(/2026-12-03|\d{2}\/\d{2}\//)
    expect(stamp).toHaveStyle({ marginLeft: 'auto' })
  })

  it('falls back to the connection label while the server sends no per-kind map', () => {
    vi.mocked(useSmKindStamp).mockReturnValue({ at: '2026-12-03T15:32:11.000Z', perKind: false })
    render(<SmLastSyncStamp kind="shifts" />)
    expect(screen.getByTestId('sm-last-sync').textContent ?? '').toMatch(expectedPattern('reportHeader.lastSync'))
  })

  it('renders nothing while no sync has run', () => {
    vi.mocked(useSmKindStamp).mockReturnValue({ at: null, perKind: true })
    const { container } = render(<SmLastSyncStamp kind="customers" />)
    expect(container).toBeEmptyDOMElement()
  })
})
