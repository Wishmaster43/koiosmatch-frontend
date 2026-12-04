/**
 * StatusLine.test: the one status idiom (CONSISTENT-STATUS-1). Tone picks icon and colour, the label takes the
 * SectionTitle identity, meta on the row, detail under it, the documented icon override.
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HelpCircle } from 'lucide-react'
import StatusLine from './StatusLine'
import { sectionTitleStyle } from './typography'

const svgClass = (root: HTMLElement) => root.querySelector('svg')?.getAttribute('class') ?? ''

describe('StatusLine', () => {
  it('renders the label as a SectionTitle in the tone colour with the tone icon and the tone attribute', () => {
    render(<StatusLine tone="success" label="Connection works" testId="line" />)
    const root = screen.getByTestId('line')
    expect(root).toHaveAttribute('data-tone', 'success')
    const label = screen.getByText('Connection works')
    expect(label).toHaveInlineStyle({ fontWeight: String(sectionTitleStyle.fontWeight), color: 'var(--color-success-text)' })
    expect(svgClass(root)).toMatch(/check/)
    expect(root.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('renders meta on the row and detail as a paragraph under it, and neither when absent', () => {
    const { rerender } = render(<StatusLine tone="danger" label="Connection failed" meta="checked on 04-12-2026 12:30" detail="Invalid credentials" testId="line" />)
    expect(screen.getByText('checked on 04-12-2026 12:30').tagName).toBe('SPAN')
    const detail = screen.getByText('Invalid credentials')
    expect(detail.tagName).toBe('P')
    expect(svgClass(screen.getByTestId('line'))).toMatch(/x/)
    rerender(<StatusLine tone="danger" label="Connection failed" testId="line" />)
    expect(screen.queryByText('checked on 04-12-2026 12:30')).not.toBeInTheDocument()
    expect(screen.getByTestId('line').querySelector('p')).toBeNull()
  })

  it('uses the dashed circle for muted and the triangle for warning', () => {
    const { rerender } = render(<StatusLine tone="muted" label="Not active" testId="line" />)
    expect(svgClass(screen.getByTestId('line'))).toMatch(/dashed/)
    rerender(<StatusLine tone="warning" label="Capped" testId="line" />)
    expect(svgClass(screen.getByTestId('line'))).toMatch(/triangle/)
  })

  it('takes a documented icon override and a native title', () => {
    render(<StatusLine tone="muted" label="Not checked yet" icon={HelpCircle} title="raw server text" testId="line" />)
    const root = screen.getByTestId('line')
    expect(svgClass(root)).toMatch(/question-mark|help/)
    expect(root).toHaveAttribute('title', 'raw server text')
  })
})
