/**
 * FieldInput select (WORKFLOW-STORED-DUTCH-VALUES-1, batch V): a stored value outside the schema's
 * current option set (a legacy Dutch spelling the BE still reads) renders under its own
 * workflows:fieldOptions label and stays selectable; a value inside the set adds no extra row;
 * picking a current option writes that option's contract value. Real i18n instance (the labels
 * are the assertion), transport mocked offline (the field renders no lookup).
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import i18n from '@/i18n'
import { FieldInput } from './fields'

vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  default: { get: vi.fn().mockRejectedValue(new Error('offline')), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))

const field = {
  key: 'status', label: 'Status', type: 'select', default: 'all',
  options: [{ value: 'all', label: 'All statuses' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }],
}
const opt = (label: string) => i18n.t(`fieldOptions.${label}`, { ns: 'workflows' })
// The picker's trigger (a disclosure button; the clear button beside it is not it) and its open option list.
const trigger = () => document.querySelector('button[aria-haspopup="listbox"]') as HTMLButtonElement
const optionLabels = () => {
  const list = document.getElementById(trigger().getAttribute('aria-controls') as string) as HTMLElement
  return within(list).getAllByRole('button').map(b => b.textContent)
}

describe('FieldInput select · stored value outside the option set', () => {
  it('shows a legacy stored value under its fieldOptions label and keeps it selectable', async () => {
    const onChange = vi.fn()
    render(<FieldInput field={field} value="actief" onChange={onChange} />)
    expect(trigger()).toHaveTextContent(opt('actief'))
    expect(opt('actief')).not.toBe('fieldOptions.actief')

    fireEvent.click(trigger())
    await screen.findByText(opt('All statuses'))
    // The legacy row sits after the contract options, under its translated label.
    expect(optionLabels()).toEqual([opt('All statuses'), opt('Active'), opt('Inactive'), opt('actief')])

    fireEvent.click(screen.getByText(opt('Active')))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('status', 'active'))
  })

  it('adds no extra row when the stored value is a current option', async () => {
    render(<FieldInput field={field} value="active" onChange={vi.fn()} />)
    expect(trigger()).toHaveTextContent(opt('Active'))
    fireEvent.click(trigger())
    await screen.findByText(opt('All statuses'))
    expect(optionLabels()).toEqual([opt('All statuses'), opt('Active'), opt('Inactive')])
  })

  it('shows the schema default without a stored value', () => {
    render(<FieldInput field={field} value={undefined} onChange={vi.fn()} />)
    expect(trigger()).toHaveTextContent(opt('All statuses'))
  })
})
