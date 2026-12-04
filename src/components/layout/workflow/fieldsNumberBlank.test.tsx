/**
 * fields · NUMBER-BLANK-1: a cleared number field hands '' (blank) to onChange, never Number('') = 0.
 * The engine reads a blank limit as "no cap" (BaseModule::limit: blank → null) but clamps 0 to 1, so a
 * cleared "Max. items" used to sync exactly one record.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import '@/i18n'
import { FieldInput } from './fields'
import type { SchemaField } from '@/modules/types'

// House form (TEARDOWN-LOG-1): the field editor's module graph carries the API client; keep every request offline.
vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  default: { get: vi.fn().mockRejectedValue(new Error('offline')), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))

const field: SchemaField = { key: 'limit', label: 'Max. items', type: 'number' }

describe('FieldInput · number field blank handling', () => {
  it('stores a typed value as a number', () => {
    const onChange = vi.fn()
    render(<FieldInput field={field} value={undefined} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Max. items'), { target: { value: '500' } })
    expect(onChange).toHaveBeenCalledWith('limit', 500)
  })

  it("stores a cleared field as '' (blank), never as 0", () => {
    const onChange = vi.fn()
    render(<FieldInput field={field} value={500} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Max. items'), { target: { value: '' } })
    expect(onChange).toHaveBeenCalledWith('limit', '')
    expect(onChange).not.toHaveBeenCalledWith('limit', 0)
  })

  it('shows a cleared field empty instead of falling back to the schema default', () => {
    render(<FieldInput field={{ ...field, default: 500 }} value="" onChange={vi.fn()} />)
    expect(screen.getByLabelText('Max. items')).toHaveValue(null)
  })
})
