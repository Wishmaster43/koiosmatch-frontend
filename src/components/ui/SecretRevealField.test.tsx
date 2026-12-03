/**
 * SecretRevealField.test (SHARED-UNIT-TEST-1): the masked face, the eye in both states, the spinner
 * and the error line of the dumb reveal atom; the fetch itself belongs to the caller's hook.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SecretRevealField from './SecretRevealField'

const base = { maskedText: '•••••••• 7f3a', revealLabel: 'Show key', hideLabel: 'Hide key', onReveal: vi.fn(), onHide: vi.fn() }

describe('SecretRevealField', () => {
  it('paints the mask and an eye named by revealLabel; the click asks the caller to reveal', async () => {
    const onReveal = vi.fn()
    render(<SecretRevealField {...base} onReveal={onReveal} />)
    expect(screen.getByTestId('secret-face')).toHaveTextContent('•••••••• 7f3a')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Show key' }))
    expect(onReveal).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Hide key' })).toBeNull()
  })

  it('paints the value and an eye named by hideLabel; the click asks the caller to hide', async () => {
    const onHide = vi.fn()
    render(<SecretRevealField {...base} value="sk-live-abcdef7f3a" onHide={onHide} />)
    expect(screen.getByTestId('secret-face')).toHaveTextContent('sk-live-abcdef7f3a')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Hide key' }))
    expect(onHide).toHaveBeenCalledTimes(1)
  })

  it('disables the eye while loading and keeps the mask', () => {
    render(<SecretRevealField {...base} loading />)
    expect(screen.getByRole('button', { name: 'Show key' })).toBeDisabled()
    expect(screen.getByTestId('secret-face')).toHaveTextContent('•••••••• 7f3a')
  })

  it('renders the translated error line under the face and none without an error', () => {
    const { rerender } = render(<SecretRevealField {...base} error="No permission." />)
    expect(screen.getByText('No permission.')).toBeInTheDocument()
    rerender(<SecretRevealField {...base} error={null} />)
    expect(screen.queryByText('No permission.')).toBeNull()
  })
})
