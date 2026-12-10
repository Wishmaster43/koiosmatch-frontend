/**
 * MAPS-STADIA-BRAND-1 (Danny 10-12, verbatim: "update alles op FE waar opencage staat en
 * openstreest met STADIAMAPS"): the geocoding provider reads "Stadia Maps" in every locale
 * value that names it. A bare "Stadia", or an OpenCage / OpenStreetMap mention, in a
 * translated value is a finding. One pinned exception mirrors the backend byte for byte and
 * moves in the lockstep bucket of the row, never here: the lookupSeeds.workflowNames values
 * (the seed names the backend seeds; their keys derive from the English seed name). The map
 * attribution is code (lib/mapTiles.ts), not a locale value, and keeps the licence credits.
 *
 * Plain .js — the walker needs node:fs (no @types/node in this repo).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'

const LOCALES = ['nl', 'en', 'de', 'fr', 'es', 'it', 'pt']
const ROOT = 'src/i18n/locales'
// Key paths whose VALUE mirrors a backend string (bucket B of the row).
const MIRROR_PATHS = [/^lookupSeeds\.workflowNames\./]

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
        if (MIRROR_PATHS.some(re => re.test(path))) continue
        if (/opencage|openstreetmap/i.test(value) || /Stadia(?! Maps)/.test(value)) offenders.push(`${file}:${path}`)
      }
    }
    expect(offenders).toEqual([])
  })
})
