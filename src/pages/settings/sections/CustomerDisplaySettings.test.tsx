/**
 * customerDisplay schema (rendered via the generic SchemaSection) —
 * CHIPKLEUR-INSTELBAAR-1 coverage: an absent toggle/colour must keep today's
 * behaviour (nothing changes until a tenant saves something), and an invalid
 * colour must be rejected IN THE FIELD before it ever reaches the API — mirrors
 * the backend's ChipColor rule (App\Rules\ChipColor) so a tenant gets a useful
 * message instead of a 422.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import i18n from '@/i18n'
import api from '@/lib/api'
// vi.mocked() gives the mocked-module factory's plain vi.fn()s their real Mock typing at every call site.
const mockedApi = vi.mocked(api, true)
import SchemaSection, { type Schema } from '../components/SchemaSection'
import customerDisplayRaw from '../schemas/customerDisplay'

// See CustomerDisplaySettings.tsx's own comment: the schema module is untyped .js.
const customerDisplay = customerDisplayRaw as Schema

vi.mock('@/lib/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
// SchemaSection gates its Save button on settings.update (X-29/AF:orphans-4-2, 713175d3):
// this test exercises the editor path, so the mocked viewer holds that permission.
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => true }) }))

// Resolve the active locale's own copy so assertions never guess/hardcode a language.
const st = (key: string) => i18n.t(key, { ns: 'settings' })

beforeEach(() => {
  vi.clearAllMocks()
  mockedApi.get.mockResolvedValue({ data: {} })
  mockedApi.post.mockResolvedValue({})
})

describe('customerDisplay · new toggle flags default ON (today\'s behaviour)', () => {
  it.each([
    'customer_contact_table_color_location',
    'customer_contact_table_color_department',
    'customer_department_table_color_location',
    'customer_location_table_color_status',
    'customer_department_table_color_status',
  ])('%s stays checked when absent from /settings', async (key: string) => {
    render(<SchemaSection schema={customerDisplay} />)
    const label = st(`customerDisplay.fields.${key}.label`)
    await waitFor(() => expect(screen.getByRole('switch', { name: label })).toBeInTheDocument())
    expect(screen.getByRole('switch', { name: label })).toHaveAttribute('aria-checked', 'true')
  })
})

describe('customerDisplay · chip colours keep the documented default when absent', () => {
  it('pre-fills the location/department chip colour fields with the backend fallback', async () => {
    render(<SchemaSection schema={customerDisplay} />)
    const locationLabel = st('customerDisplay.fields.customer_location_chip_color.label')
    const departmentLabel = st('customerDisplay.fields.customer_department_chip_color.label')
    await waitFor(() => expect(screen.getByRole('textbox', { name: locationLabel })).toHaveValue('var(--color-secondary)'))
    expect(screen.getByRole('textbox', { name: departmentLabel })).toHaveValue('var(--color-violet)')
  })
})

// Render the section and return the location chip-colour field once its mount effects ran.
// findByRole can resolve on the commit that mounts the fields while ColorField's re-sync effect is
// still queued (a loaded CI runner, red on c2e51aa03); the first change event then flushes that
// effect after the keystroke, the draft snaps back and blur commits the old value, so the error
// never shows. A same-props rerender inside act flushes the queued effects first: the test types
// into a settled field, as a user does.
async function settledLocationColour(): Promise<HTMLElement> {
  const { rerender } = render(<SchemaSection schema={customerDisplay} />)
  const label = st('customerDisplay.fields.customer_location_chip_color.label')
  const input = await screen.findByRole('textbox', { name: label })
  rerender(<SchemaSection schema={customerDisplay} />)
  return input
}

describe('customerDisplay · invalid colour is rejected in the field (CHIPKLEUR-INSTELBAAR-1)', () => {
  it('shows the validation message and never becomes savable for a bad value', async () => {
    const input = await settledLocationColour()

    // Not a hex, not a --color-* token — the exact shape App\Rules\ChipColor rejects.
    fireEvent.change(input, { target: { value: 'javascript:alert(1)' } })
    fireEvent.blur(input)

    // The wait inherits the one global asyncUtilTimeout (src/test/setup.js, CI-TIMING-2): a saturated CI
    // runner rendered the message after 1087 ms once and after 6044 ms on 06-11; it still resolves the
    // instant the message appears, so the cap only decides how long a real failure takes to report.
    expect(await screen.findByText(st('common.invalidColorValue'))).toBeInTheDocument()
    // Nothing became dirty, so Save must stay disabled — the invalid value never
    // reaches the form's own values, let alone the API.
    expect(screen.getByRole('button', { name: st('common.save') })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: st('common.save') }))
    expect(mockedApi.post).not.toHaveBeenCalled()
  })

  it('accepts a valid hex value, clears the error and saves the exact key', async () => {
    const input = await settledLocationColour()

    // eslint-disable-next-line no-restricted-syntax -- DATA: a tenant-typed hex value under test, not a UI colour choice
    fireEvent.change(input, { target: { value: '#0EA5E9' } })
    fireEvent.blur(input)
    expect(screen.queryByText(st('common.invalidColorValue'))).toBeNull()

    // The wait inherits the one global asyncUtilTimeout (src/test/setup.js): under full-suite CPU
    // load the dirty cycle was measured at 3048 ms once, the assertion itself is not timing-sensitive.
    const saveBtn = await waitFor(() => {
      const btn = screen.getByRole('button', { name: st('common.save') })
      expect(btn).toBeEnabled()
      return btn
    })
    fireEvent.click(saveBtn)

    await waitFor(() => expect(mockedApi.post).toHaveBeenCalled())
    const [url, body] = mockedApi.post.mock.calls[0] as [string, Record<string, unknown>]
    expect(url).toBe('/settings')
    // eslint-disable-next-line no-restricted-syntax -- DATA: the same tenant-typed hex value entered above
    expect(body.customer_location_chip_color).toBe('#0EA5E9')
  })
})
