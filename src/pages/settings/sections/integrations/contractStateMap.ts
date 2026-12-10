/**
 * contractStateMap (HF-CONTRACT-STATE-MAP-SCREEN-1) — the pure reader of the tenant setting
 * `helloflex_contract_state_map` ({ HelloFlex contract state id (digits): Koios contract status })
 * into display rows; kept apart from the block so the component file only exports a component.
 */
export const CONTRACT_STATE_MAP_KEY = 'helloflex_contract_state_map'

export interface ContractStateRow { stateId: string; status: string }

// One row per mapped state id, sorted numerically; only string statuses count (a corrupt value is
// data the server owns, so it is skipped, never rendered as "[object Object]").
export function toContractStateRows(raw: unknown): ContractStateRow[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return []
  return Object.entries(raw as Record<string, unknown>)
    .filter(([, status]) => typeof status === 'string' && status !== '')
    .map(([stateId, status]) => ({ stateId, status: status as string }))
    .sort((a, b) => Number(a.stateId) - Number(b.stateId) || a.stateId.localeCompare(b.stateId))
}
