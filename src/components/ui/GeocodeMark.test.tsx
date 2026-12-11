/**
 * GeocodeMark — the Stadia Maps mark (MAPS-STADIA-BRAND-1): one accessible name by
 * default, a caller-supplied title wins, the lucide-style size prop sizes the svg,
 * and the five shapes of the official logo paint in one colour (currentColor
 * unless the caller passes one).
 */
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import GeocodeMark from './GeocodeMark'

// Reads the fill of every shape of a rendered mark, in document order.
const fillsOf = (img: HTMLElement) => Array.from(img.querySelectorAll('path')).map(p => p.getAttribute('fill'))

describe('GeocodeMark', () => {
  it('renders an image named Stadia Maps by default, 24px', () => {
    render(<GeocodeMark />)
    const img = screen.getByRole('img', { name: 'Stadia Maps' })
    expect(img.tagName.toLowerCase()).toBe('svg')
    expect(img).toHaveAttribute('width', '24')
    expect(img).toHaveAttribute('height', '24')
  })

  it('paints all five shapes of the official mark in currentColor by default, inside the 96-unit brand box', () => {
    render(<GeocodeMark />)
    const img = screen.getByRole('img', { name: 'Stadia Maps' })
    expect(img).toHaveAttribute('viewBox', '0 0 96 96')
    expect(fillsOf(img)).toEqual(Array(5).fill('currentColor'))
  })

  it('takes a caller title, size and colour, and paints every shape in that colour without strokes', () => {
    render(<GeocodeMark title="Map" size={16} color="rgb(1, 2, 3)" />)
    const img = screen.getByRole('img', { name: 'Map' })
    expect(img).toHaveAttribute('height', '16')
    expect(fillsOf(img)).toEqual(Array(5).fill('rgb(1, 2, 3)'))
    expect(img.querySelectorAll('[stroke]')).toHaveLength(0)
  })
})
