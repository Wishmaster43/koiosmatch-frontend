/**
 * catalogLookup.test — the pure catalogue and effort lookups on the backend list shape.
 */
import { describe, it, expect } from 'vitest'
import { catalogEntryFor, modelSupportsEffort, costHintText } from './catalogLookup'
import type { KoiosCatalogEntry, KoiosModelInfo } from './types'

const CATALOG: KoiosCatalogEntry[] = [
  { id: 'm1', label: 'Model One', input: 3, output: 15, legacy: false },
]
const AVAILABLE: KoiosModelInfo[] = [
  { id: 'm1-dated', display_name: 'One', catalog_id: 'm1', linkable: true, supports_effort: true },
  { id: 'plain', display_name: 'Plain', catalog_id: null, linkable: false, supports_effort: false },
  { id: 'noflag', display_name: 'No flag', catalog_id: 'nf', linkable: true },
]
const fmt = (v: number) => `E${v}`

describe('catalogEntryFor', () => {
  it('finds an entry by id and returns undefined for an unknown id', () => {
    expect(catalogEntryFor(CATALOG, 'm1')?.label).toBe('Model One')
    expect(catalogEntryFor(CATALOG, 'zzz')).toBeUndefined()
    expect(catalogEntryFor(undefined, 'm1')).toBeUndefined()
  })
})

describe('modelSupportsEffort', () => {
  it('matches on catalog_id and on id, and is undefined when unknown', () => {
    expect(modelSupportsEffort(AVAILABLE, 'm1')).toBe(true)
    expect(modelSupportsEffort(AVAILABLE, 'plain')).toBe(false)
    expect(modelSupportsEffort(AVAILABLE, 'nf')).toBeUndefined()
    expect(modelSupportsEffort(AVAILABLE, 'unknown')).toBeUndefined()
  })
})

describe('costHintText', () => {
  it('formats input and output per 1M and is null for a missing entry', () => {
    expect(costHintText(CATALOG[0], fmt, 'per 1M')).toBe('E3 / E15 per 1M')
    expect(costHintText(undefined, fmt, 'per 1M')).toBeNull()
  })
})
