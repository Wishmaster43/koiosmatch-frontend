/**
 * HelloflexSettings — the Links sub-tab opens the links panel for the helloflex system; the
 * Contractmap sub-tab mounts the type map and, under it, the read-only state map block.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '@/i18n'
import HelloflexSettings from './HelloflexSettings'

vi.mock('./IntegrationConnectionCard', () => ({ default: () => <div>connection</div> }))
vi.mock('./IntegrationMappingsTable', () => ({ default: () => <div>mappings</div> }))
vi.mock('../HelloflexContractMapSettings', () => ({ default: () => <div>contractmap</div> }))
vi.mock('./HelloflexContractStateMapBlock', () => ({ default: () => <div>statemap</div> }))
vi.mock('./links/IntegrationLinksPanel', () => ({ default: ({ system }: { system: string }) => <div>links:{system}</div> }))

describe('HelloflexSettings', () => {
  // The Links tab sits after the existing tabs and mounts the panel with the preset system.
  it('shows the Links tab last and opens the helloflex links panel', async () => {
    render(<HelloflexSettings />)
    const tabs = screen.getAllByRole('tab')
    expect(tabs.at(-1)).toHaveTextContent(i18n.t('integrations.tabs.links', { ns: 'settings' }))
    await userEvent.click(tabs.at(-1)!)
    expect(screen.getByText('links:helloflex')).toBeInTheDocument()
  })

  // HF-CONTRACT-STATE-MAP-SCREEN-1: the state map block sits under the type map on the same tab.
  it('mounts the contract type map and the read-only state map block on the Contractmap tab', async () => {
    render(<HelloflexSettings />)
    await userEvent.click(screen.getByRole('tab', { name: i18n.t('integrations.tabs.contractmap', { ns: 'settings' }) }))
    expect(screen.getByText('contractmap')).toBeInTheDocument()
    expect(screen.getByText('statemap')).toBeInTheDocument()
  })
})
