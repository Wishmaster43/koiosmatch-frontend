/**
 * ScopeEditor — audit finding: the permission-level control was a bare native
 * <select> instead of the shared SearchSelect (§4/§11). Covers the toggle-on/off
 * path, the level-picker trigger text, picking a level via SearchSelect, and that
 * an OFF row's level control is disabled (not just dimmed).
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '@/i18n'
import ScopeEditor from './ScopeEditor'
import { SCOPE_ENTITIES } from './constants'

const st = (key: string, opts?: object) => i18n.t(key, { ns: 'settings', ...opts })

afterEach(() => cleanup())

describe('ScopeEditor', () => {
  it('toggling an entity on defaults its level to read', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<ScopeEditor value={{}} onChange={onChange} />)

    await user.click(screen.getAllByRole('switch')[0])
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ candidates: 'read' }))
  })

  it('shows the current level on the SearchSelect trigger for an enabled entity', () => {
    render(<ScopeEditor value={{ candidates: 'read_write' }} onChange={() => {}} />)
    expect(screen.getByRole('button', { name: st('apiKeys.scopes.candidates') })).toHaveTextContent(st('apiKeys.level.read_write'))
  })

  it('disables the level trigger while the entity is off', () => {
    render(<ScopeEditor value={{}} onChange={() => {}} />)
    expect(screen.getByRole('button', { name: st('apiKeys.scopes.candidates') })).toBeDisabled()
  })

  it('picking a level via SearchSelect reports the new map', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<ScopeEditor value={{ candidates: 'read' }} onChange={onChange} />)

    await user.click(screen.getByRole('button', { name: st('apiKeys.scopes.candidates') }))
    await user.click(await screen.findByText(st('apiKeys.level.read_write')))

    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ candidates: 'read_write' }))
  })

  it('the five candidate dossier scopes render and toggle', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<ScopeEditor value={{}} onChange={onChange} />)

    // The five new scopes should render with their labels.
    expect(screen.getByRole('button', { name: st('apiKeys.scopes.candidate_notes') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: st('apiKeys.scopes.candidate_documents') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: st('apiKeys.scopes.candidate_conversations') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: st('apiKeys.scopes.candidate_educations') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: st('apiKeys.scopes.candidate_references') })).toBeInTheDocument()

    // Toggling one of them on sends its key in the scopes body exactly like an existing one.
    const switches = screen.getAllByRole('switch')
    const candidateNotesSwitch = switches.find(s => {
      const parent = s.closest('div')
      return parent?.textContent?.includes(st('apiKeys.scopes.candidate_notes'))
    })

    await user.click(candidateNotesSwitch!)
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ candidate_notes: 'read' }))
  })
})

// SCOPE-LEVEL-READONLY-1: the backend's per-entity level hint narrows the picker; a single
// offered level renders as text (no dead picker), the default level follows the hint.
describe('ScopeEditor · offered levels (SCOPE-LEVEL-READONLY-1)', () => {
  it('renders a read-only entity as plain text instead of a picker', () => {
    render(<ScopeEditor value={{ company: 'read' }} onChange={() => {}} levelsByEntity={{ company: ['read'], candidates: ['read', 'read_write'] }} />)
    expect(screen.queryByRole('button', { name: st('apiKeys.scopes.company') })).toBeNull()
    expect(screen.getByLabelText(st('apiKeys.scopes.company'))).toHaveTextContent(st('apiKeys.level.read'))
    // Other LISTED rows keep their picker (X-25: the rows are the hint's keys).
    expect(screen.getByRole('button', { name: st('apiKeys.scopes.candidates') })).toBeInTheDocument()
  })

  it('keeps a stored level the hint no longer offers pickable (visible and changeable)', () => {
    render(<ScopeEditor value={{ company: 'read_write' }} onChange={() => {}} levelsByEntity={{ company: ['read'] }} />)
    expect(screen.getByRole('button', { name: st('apiKeys.scopes.company') })).toHaveTextContent(st('apiKeys.level.read_write'))
  })

  it('defaults a toggled-on entity to the first offered level', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<ScopeEditor value={{}} onChange={onChange} levelsByEntity={{ candidates: ['read_write'] }} />)
    await user.click(screen.getAllByRole('switch')[0])
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ candidates: 'read_write' }))
  })

  it('keeps every level when there is no hint (today\'s behaviour)', () => {
    render(<ScopeEditor value={{ company: 'read' }} onChange={() => {}} />)
    expect(screen.getByRole('button', { name: st('apiKeys.scopes.company') })).toBeInTheDocument()
  })
})

// SCOPE-LEVEL-READONLY-2: a hint key present with an EMPTY array means "no level offered
// at all" (no partner route yet) — distinct from an absent key, which keeps every level.
describe('ScopeEditor · empty hint disables the row (SCOPE-LEVEL-READONLY-2)', () => {
  it('disables the toggle and never posts the entity when the hint is []', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<ScopeEditor value={{}} onChange={onChange} levelsByEntity={{ documents: [], candidates: ['read', 'read_write'] }} />)

    const switches = screen.getAllByRole('switch')
    const documentsSwitch = switches.find((s) => s.closest('div')?.textContent?.includes(st('apiKeys.scopes.documents')))
    expect(documentsSwitch).toBeDisabled()

    await user.click(documentsSwitch!)
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByLabelText(st('apiKeys.scopes.documents'))).toHaveTextContent(st('apiKeys.scopes.noLevelOffered'))
    // Other LISTED rows keep their picker (X-25: the rows are the hint's keys).
    expect(screen.getByRole('button', { name: st('apiKeys.scopes.candidates') })).toBeInTheDocument()
  })

  it('keeps a stored grant revocable even after the hint drops to []', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<ScopeEditor value={{ documents: 'read' }} onChange={onChange} levelsByEntity={{ documents: [] }} />)

    const switches = screen.getAllByRole('switch')
    const documentsSwitch = switches.find((s) => s.closest('div')?.textContent?.includes(st('apiKeys.scopes.documents')))
    // The toggle stays ON and ENABLED, so the existing grant can be revoked.
    expect(documentsSwitch).toBeChecked()
    expect(documentsSwitch).not.toBeDisabled()

    await user.click(documentsSwitch!)
    expect(onChange).toHaveBeenCalledWith(expect.not.objectContaining({ documents: expect.anything() }))
  })
})

// X-25: the rows follow the backend's scope-entity list once the level hint is loaded.
describe('ScopeEditor rows follow the backend scope list (X-25)', () => {
  it('renders exactly the entities the hint lists, in server order', () => {
    const { container } = render(
      <ScopeEditor value={{}} onChange={() => {}} levelsByEntity={{ vacancies: ['read'], candidates: ['read', 'read_write'] }} />,
    )
    expect(screen.getAllByRole('switch')).toHaveLength(2)
    const text = container.textContent ?? ''
    expect(text.indexOf(st('apiKeys.scopes.vacancies'))).toBeGreaterThanOrEqual(0)
    expect(text.indexOf(st('apiKeys.scopes.vacancies'))).toBeLessThan(text.indexOf(st('apiKeys.scopes.candidates')))
    expect(screen.queryByText(st('apiKeys.scopes.orders'))).toBeNull()
  })

  it('keeps a stored grant on an entity the backend no longer lists, so it can be revoked', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<ScopeEditor value={{ orders: 'read' }} onChange={onChange} levelsByEntity={{ candidates: ['read', 'read_write'] }} />)
    expect(screen.getAllByRole('switch')).toHaveLength(2)
    expect(screen.getByText(st('apiKeys.scopes.orders'))).toBeInTheDocument()

    await user.click(screen.getAllByRole('switch')[1])
    expect(onChange).toHaveBeenCalledWith({})
  })

  it('falls back to the seed list while the hint is empty (loading or failed)', () => {
    render(<ScopeEditor value={{}} onChange={() => {}} />)
    expect(screen.getAllByRole('switch')).toHaveLength(SCOPE_ENTITIES.length)
  })

  it('shows the bare entity id for a backend entity whose label has not shipped', () => {
    render(<ScopeEditor value={{}} onChange={() => {}} levelsByEntity={{ brand_new_scope: ['read'] }} />)
    expect(screen.getByText('brand_new_scope')).toBeInTheDocument()
    expect(screen.queryByText('apiKeys.scopes.brand_new_scope')).toBeNull()
  })
})
