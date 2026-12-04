/**
 * TIMED-FLAG-1: a bare `setX(true); setTimeout(() => setX(false), ms)` pair leaves a timer that
 * outlives its component and updates state on a torn-down tree (CI red on b7fe1367a, 03-12:
 * vitest 5 reports the late setState as an unhandled "window is not defined"). The shared
 * `hooks/useTimedFlag` clears the timer on unmount. This guard counts the unprotected sites
 * (a timer kept in a ref that is cleared on unmount is not counted) and pins the count as a
 * ratchet: it may only go down, so the existing sites migrate in batches.
 *
 * Plain .js: the walker needs node:fs (no @types/node in this repo).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'

// A timer whose only job is to flip a state setter back; a `ref.current =` assignment in front means it is cleared elsewhere.
const BARE_FLIP_TIMER = /(?<!\.current\s{0,3}=\s{0,3})(?:window\.)?setTimeout\(\s*\(\)\s*=>\s*set[A-Z]\w*\((?:false|null|''|""|\{\}|\[\])\)\s*,\s*\d+\s*\)/g
// Pinned ceiling: lower it whenever a batch of sites adopts useTimedFlag, never raise it.
const CEILING = 36

// Collects every non-test source file under src.
const sources = dir => readdirSync(dir).flatMap(name => {
  const p = `${dir}/${name}`
  if (statSync(p).isDirectory()) return sources(p)
  return /\.(tsx?|jsx?)$/.test(name) && !/\.test\.|\.d\.ts$/.test(name) ? [p] : []
})

describe('TIMED-FLAG-1: no new bare state-flip timers outside useTimedFlag', () => {
  it('the count of unprotected flip timers never grows', () => {
    const hits = []
    for (const p of sources('src')) {
      if (p.endsWith('/useTimedFlag.ts')) continue
      for (const m of readFileSync(p, 'utf8').matchAll(BARE_FLIP_TIMER)) hits.push(`${p}: ${m[0].slice(0, 70)}`)
    }
    expect(hits.length, `bare flip timers (${hits.length}), use hooks/useTimedFlag:\n${hits.join('\n')}`).toBeLessThanOrEqual(CEILING)
  })

  // Self-test of the matcher: the bare pair and the window-prefixed form hit; a ref-kept timer does not.
  it('BARE_FLIP_TIMER matches the bare forms and skips a ref-kept timer', () => {
    const hit = s => [...s.matchAll(BARE_FLIP_TIMER)].length
    expect(hit('setSaved(true); setTimeout(() => setSaved(false), 2000)')).toBe(1)
    expect(hit('window.setTimeout(() => setCopied(null), 2000)')).toBe(1)
    expect(hit('timerRef.current = setTimeout(() => setCopied(false), 2000)')).toBe(0)
    expect(hit('setTimeout(() => refetch(), 2000)')).toBe(0)
  })
})
