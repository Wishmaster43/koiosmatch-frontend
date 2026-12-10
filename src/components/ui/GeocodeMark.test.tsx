/**
 * GeocodeMark — the Stadia Maps mark (MAPS-STADIA-BRAND-1): one accessible name by
 * default, a caller-supplied title wins, and the lucide-style size prop sizes the svg.
 */
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import GeocodeMark from './GeocodeMark'

describe('GeocodeMark', () => {
  it('renders an image named Stadia Maps by default, 24px', () => {
    render(<GeocodeMark />)
    const img = screen.getByRole('img', { name: 'Stadia Maps' })
    expect(img.tagName.toLowerCase()).toBe('svg')
    expect(img).toHaveAttribute('width', '24')
    expect(img).toHaveAttribute('height', '24')
  })

  it('takes a caller title and size, and paints pin and map in the given colour', () => {
    render(<GeocodeMark title="Kaart" size={16} color="rgb(1, 2, 3)" />)
    const img = screen.getByRole('img', { name: 'Kaart' })
    expect(img).toHaveAttribute('height', '16')
    const strokes = Array.from(img.querySelectorAll('path')).map(p => p.getAttribute('stroke'))
    expect(strokes).toEqual(['rgb(1, 2, 3)', 'rgb(1, 2, 3)'])
    expect(img.querySelector('circle')).toHaveAttribute('fill', 'rgb(1, 2, 3)')
  })
})
