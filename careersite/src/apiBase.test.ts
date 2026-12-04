/**
 * apiBase.test: the one resolution of the public API base shared by api.ts (runtime) and the build-time
 * CSP of careersite/vite.config.ts (CAREERSITE-CSP-META-1).
 */
import { describe, it, expect } from 'vitest'
import { DEFAULT_CAREER_API_BASE, resolveCareerApiBase } from './apiBase'

describe('resolveCareerApiBase', () => {
  it('falls back to the local Herd dev host when nothing is configured', () => {
    expect(resolveCareerApiBase(undefined)).toBe(DEFAULT_CAREER_API_BASE)
    expect(DEFAULT_CAREER_API_BASE).toBe('http://koiosmatch-api.test/api')
  })

  it('returns a configured base verbatim, absolute or relative', () => {
    expect(resolveCareerApiBase('https://api.example.nl/api')).toBe('https://api.example.nl/api')
    expect(resolveCareerApiBase('/api')).toBe('/api')
  })
})
