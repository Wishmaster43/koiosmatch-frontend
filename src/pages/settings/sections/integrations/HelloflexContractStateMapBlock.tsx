/**
 * HelloflexContractStateMapBlock (HF-CONTRACT-STATE-MAP-SCREEN-1) — read-only view of the tenant
 * setting `helloflex_contract_state_map` ({ HelloFlex contract state id (digits): Koios contract
 * status }) under the HelloFlex Contractmap tab (INTEGRATIONS-SCREENS-1 Q8, Danny 23-11). The map
 * rides the shared GET /settings blob (useAllSettings, LIVE-DATA-1: a save elsewhere refreshes it);
 * nothing here writes. The bureau confirms new state ids as live HelloFlex traffic shows them, so
 * the block renders whatever the server holds today, seeded or confirmed.
 */
import { useTranslation } from 'react-i18next'
import { Caption, Mono, SectionTitle, PageSubtitle, tableHeadStyle } from '@/components/ui/typography'
import { useAllSettings, getJsonSetting } from '@/lib/settings/useAllSettings'
import SettingsLoadBanner from '@/pages/settings/components/SettingsLoadBanner'
import { labelOrRaw } from '@/lib/labelOrRaw'
import { CONTRACT_STATE_MAP_KEY, toContractStateRows } from './contractStateMap'

// Cell layout only; identity comes from the typography atoms (§4).
const cellStyle = { padding: '6px 10px', borderTop: '1px solid var(--border)' } as const

// Renders the served map as a two-column table; loading and failed states come from the shared
// settings banner, an empty map reads as an honest empty line.
export default function HelloflexContractStateMapBlock() {
  const { t, i18n } = useTranslation('settings')
  const values = useAllSettings()
  const rows = toContractStateRows(getJsonSetting<unknown>(values, CONTRACT_STATE_MAP_KEY, {}))

  return (
    <section data-testid="hf-contract-state-map" style={{ maxWidth: 640, marginTop: 28 }} aria-labelledby="hf-contract-state-map-title">
      <SectionTitle id="hf-contract-state-map-title">{t('helloflexContractStateMap.title')}</SectionTitle>
      <PageSubtitle as="p" style={{ marginTop: 2, marginBottom: 12 }}>{t('helloflexContractStateMap.subtitle')}</PageSubtitle>
      <SettingsLoadBanner />
      {rows.length === 0 ? (
        <PageSubtitle as="p">{t('helloflexContractStateMap.empty')}</PageSubtitle>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th scope="col" style={{ ...tableHeadStyle, ...cellStyle, borderTop: 0, textAlign: 'left' }}>{t('helloflexContractStateMap.colState')}</th>
              <th scope="col" style={{ ...tableHeadStyle, ...cellStyle, borderTop: 0, textAlign: 'left' }}>{t('helloflexContractStateMap.colStatus')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.stateId}>
                <td style={cellStyle}><Mono>{row.stateId}</Mono></td>
                <td style={cellStyle}>{labelOrRaw(t, i18n, `matchesView.contractStatus.${row.status}`, row.status, 'candidates')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Caption as="p" style={{ marginTop: 8 }}>{t('helloflexContractStateMap.unmappedNote')}</Caption>
    </section>
  )
}
