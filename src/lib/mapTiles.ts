/**
 * mapTiles — the single source of the map tile provider (M-004, MAPS-ONE-PROVIDER-1).
 * Stadia Maps is the configured default (EU endpoint, domain-authenticated so the
 * browser carries no key, DPA in the terms; localhost needs no key). The env
 * VITE_MAP_TILE_URL / VITE_MAP_TILE_ATTRIBUTION overrides it; a provider key, if any,
 * is a public domain-locked key inside the URL template.
 * Pure (no import.meta at call time) so csp.ts can run it inside the Vite config.
 */

export interface MapTileEnv {
  VITE_MAP_TILE_URL?: string
  VITE_MAP_TILE_ATTRIBUTION?: string
}

export interface MapTiles { url: string; attribution: string; origin: string }

// Stadia alidade_smooth on the EU endpoint; Leaflet expands {r} to @2x on retina screens.
const DEFAULT_URL = 'https://tiles-eu.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png'
// Stadia + OpenMapTiles + OpenStreetMap credits, required by the provider terms and ODbL.
const DEFAULT_ATTRIBUTION =
  '&copy; <a href="https://stadiamaps.com/" target="_blank" rel="noopener noreferrer">Stadia Maps</a> ' +
  '&copy; <a href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> ' +
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'

// Derives the CSP img-src origin from a tile template; a "{s}." subdomain becomes a wildcard.
function originOfTemplate(template: string): string {
  const wildcard = template.includes('{s}.')
  try {
    const origin = new URL(template.replace('{s}.', '')).origin
    return wildcard ? origin.replace('://', '://*.') : origin
  } catch {
    return ''
  }
}

// Resolves the active tile provider from env, falling back to Stadia when none is set.
export function resolveMapTiles(env: MapTileEnv): MapTiles {
  const url = env.VITE_MAP_TILE_URL?.trim() || DEFAULT_URL
  // Provider tiles are OSM-based (ODbL), so an empty attribution env still keeps the default credit.
  const attribution = env.VITE_MAP_TILE_ATTRIBUTION?.trim() || DEFAULT_ATTRIBUTION
  return { url, attribution, origin: originOfTemplate(url) }
}

// import.meta.env is absent when the Vite config bundles csp.ts, hence the empty fallback.
export const mapTiles: MapTiles = resolveMapTiles((import.meta.env ?? {}) as MapTileEnv)
