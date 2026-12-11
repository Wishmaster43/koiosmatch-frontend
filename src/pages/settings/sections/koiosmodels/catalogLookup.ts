/**
 * koiosmodels/catalogLookup — pure lookups over the backend catalogue list and the
 * available-model list, shared by the flavour, routing and tenant cards.
 */
import type { KoiosCatalogEntry, KoiosModelInfo } from './types'

// The catalogue row for a catalogue id, or undefined when the id is not priced.
export function catalogEntryFor(catalog: KoiosCatalogEntry[] | undefined, modelId: string): KoiosCatalogEntry | undefined {
  return catalog?.find(c => c.id === modelId)
}

// Effort support of the available entry matching the id (catalog_id or vendor id); undefined when unknown.
export function modelSupportsEffort(available: KoiosModelInfo[] | undefined, modelId: string): boolean | undefined {
  return available?.find(m => m.catalog_id === modelId || m.id === modelId)?.supports_effort
}

// Compact "input / output per 1M" hint, null when there is no priced entry.
export function costHintText(entry: KoiosCatalogEntry | undefined, formatEur: (v: number) => string, per1m: string): string | null {
  if (!entry || entry.input == null || entry.output == null) return null
  return `${formatEur(Number(entry.input))} / ${formatEur(Number(entry.output))} ${per1m}`
}
