/**
 * MAPS-STADIA-BRAND-1 (Danny 10-12, verbatim: "update alles op FE waar opencage staat en
 * openstreest met STADIAMAPS"): the geocoding provider reads "Stadia Maps" in every locale
 * value that names it. A bare "Stadia", or an OpenCage / OpenStreetMap mention, in a
 * translated value is a finding. Bucket A (2e9496d0c) covered the FE-owned values and pinned
 * the lookupSeeds.workflowNames values as the one exception; bucket B renamed those with the
 * backend seed names, so the guard now covers every value without exception (SWEEP-SCOPE-1).
 * The map attribution is code (lib/mapTiles.ts), not a locale value, and keeps the licence
 * credits.
 *
 * Plain .js — the walker needs node:fs (no @types/node in this repo).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'

const LOCALES = ['nl', 'en', 'de', 'fr', 'es', 'it', 'pt']
const ROOT = 'src/i18n/locales'

// Flattens a locale tree into [path, value] pairs for every string leaf.
const walk = (node, path, out) => {
  if (typeof node === 'string') { out.push([path, node]); return }
  if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) walk(v, path ? `${path}.${k}` : k, out)
}

describe('MAPS-STADIA-BRAND-1: the provider reads "Stadia Maps" in every locale', () => {
  it.each(LOCALES)('%s: no bare "Stadia", OpenCage or OpenStreetMap in a translated value', locale => {
    const offenders = []
    for (const file of readdirSync(`${ROOT}/${locale}`).filter(f => f.endsWith('.json'))) {
      const entries = []
      walk(JSON.parse(readFileSync(`${ROOT}/${locale}/${file}`, 'utf8')), '', entries)
      for (const [path, value] of entries) {
        if (/opencage|openstreetmap/i.test(value) || /Stadia(?! Maps)/.test(value)) offenders.push(`${file}:${path}`)
      }
    }
    expect(offenders).toEqual([])
  })
})
