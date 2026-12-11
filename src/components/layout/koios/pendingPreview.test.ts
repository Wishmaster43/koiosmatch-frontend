import { describe, it, expect } from 'vitest'
import { shapePreviewRows, findOwner } from './pendingPreview'

// A key-echo t() stand-in plus a checker stub: only the keys in `translations` exist.
const translations: Record<string, string> = {
  'koios.pendingAction.fields.title': 'Title',
  'koios.pendingAction.confidence.high': 'high',
}
const t = (key: string, opts?: { count?: number; ns?: string }) => (opts?.count != null ? `${key}|${opts.count}` : key in translations ? translations[key] : opts?.ns === 'common' ? `common:${key}` : key)
const i18n = { exists: (key: string) => key in translations }

describe('shapePreviewRows', () => {
  it('translates a legacy Dutch key and its English twin to the same label', () => {
    const { rows: legacy } = shapePreviewRows([{ label: 'titel', text: 'Belafspraak' }], t, i18n)
    const { rows: english } = shapePreviewRows([{ label: 'title', text: 'Belafspraak' }], t, i18n)
    expect(legacy[0].label).toBe('Title')
    expect(english[0].label).toBe('Title')
  })

  // KOIOS-TOOL-RESULT-KEYS-1: naam/functie resolve like name/function (no fields.* copy, so the humanised label).
  it('maps the naam and functie aliases onto the same labels as name and function', () => {
    const legacy = shapePreviewRows([{ label: 'naam', text: 'Acme' }, { label: 'functie', text: 'Nurse' }], t, i18n).rows
    const english = shapePreviewRows([{ label: 'name', text: 'Acme' }, { label: 'function', text: 'Nurse' }], t, i18n).rows
    expect(legacy.map((r) => r.label)).toEqual(['Name', 'Function'])
    expect(english.map((r) => r.label)).toEqual(['Name', 'Function'])
  })

  it('falls back to a humanised label for an unknown key', () => {
    const { rows } = shapePreviewRows([{ label: 'employer_name', text: 'Acme' }], t, i18n)
    expect(rows[0].label).toBe('Employer name')
  })

  it('hides both the legacy and the English id key', () => {
    const { rows } = shapePreviewRows([
      { label: 'kandidaat_id', text: '67742906-cb41-43d0-9a59-320c80da0923' },
      { label: 'candidate_id', text: '67742906-cb41-43d0-9a59-320c80da0923' },
    ], t, i18n)
    expect(rows).toHaveLength(0)
  })

  it('hides any row whose value is a UUID, regardless of its key', () => {
    const { rows } = shapePreviewRows([{ label: 'kandidaat', text: '67742906-cb41-43d0-9a59-320c80da0923' }], t, i18n)
    expect(rows).toHaveLength(0)
  })

  it('extracts the legacy confidence key as confidence, translated, and drops it from rows', () => {
    const { rows, confidence } = shapePreviewRows([{ label: 'zekerheid', text: 'hoog' }], t, i18n)
    expect(rows).toHaveLength(0)
    expect(confidence).toBe('high')
  })

  it('humanises an ISO date inside a preview value', () => {
    const { rows } = shapePreviewRows([{ label: 'deadline', text: '2026-09-29' }], t, i18n)
    expect(rows[0].text).toBe('29-09-2026')
  })

  it('humanises ISO dates in before/after too', () => {
    const { rows } = shapePreviewRows([{ label: 'date', before: '2026-01-01', after: '2026-09-29' }], t, i18n)
    expect(rows[0].before).toBe('01-01-2026')
    expect(rows[0].after).toBe('29-09-2026')
  })

  it('preserves row order once id/confidence rows are removed', () => {
    const { rows } = shapePreviewRows([
      { label: 'kandidaat_id', text: 'x' },
      { label: 'titel', text: 'A' },
      { label: 'zekerheid', text: 'laag' },
      { label: 'omschrijving', text: 'B' },
    ], t, i18n)
    expect(rows.map((r) => r.text)).toEqual(['A', 'B'])
  })

  it('keeps the model word as data when the confidence key does not exist', () => {
    const { confidence } = shapePreviewRows([{ label: 'zekerheid', text: 'laag' }], t, i18n)
    expect(confidence).toBe('laag')
  })
})

const ID_A = '3f2b8c1e-1111-4222-8333-444455556666'
const ID_B = '9a8b7c6d-1111-4222-8333-444455556666'

describe('bulk id rows', () => {
  it('turns an ids array into one count row without any UUID', () => {
    const { rows } = shapePreviewRows([{ label: 'candidate_ids', text: JSON.stringify([ID_A, ID_B]) }], t, i18n)
    expect(rows).toHaveLength(1)
    expect(rows[0].label).toBe('results.group.candidates')
    expect(rows[0].text).toBe('koios.pendingAction.preview.recordCount|2')
    expect(JSON.stringify(rows)).not.toContain(ID_A)
  })

  // One row per BE bulk tool: entity plural label and the namespace it is read from.
  it.each([
    ['application_ids', 'common:koios.pendingAction.preview.applications'],
    ['candidate_ids', 'results.group.candidates'],
    ['customer_ids', 'results.group.customers'],
    ['opportunity_ids', 'results.group.opportunities'],
    ['task_ids', 'results.group.tasks'],
    ['vacancy_ids', 'results.group.vacancies'],
  ])('renders %s as one translated count row', (field, label) => {
    const { rows } = shapePreviewRows([{ label: field, text: JSON.stringify([ID_A, ID_B]) }], t, i18n)
    expect(rows).toHaveLength(1)
    expect(rows[0].label).toBe(label)
    expect(rows[0].text).toBe('koios.pendingAction.preview.recordCount|2')
    expect(JSON.stringify(rows)).not.toContain(ID_A)
    expect(JSON.stringify(rows)).not.toContain(ID_B)
  })

  it('drops an ids row that is not a parsable array', () => {
    expect(shapePreviewRows([{ label: 'task_ids', text: ID_A }], t, i18n).rows).toEqual([])
  })
})

describe('findOwner', () => {
  it('never returns a raw owner UUID', () => {
    expect(findOwner([{ label: 'owner_id', text: ID_A }])).toBeNull()
  })
  it('returns a readable owner name', () => {
    expect(findOwner([{ label: 'owner', text: 'Sara' }])).toBe('Sara')
  })
})
