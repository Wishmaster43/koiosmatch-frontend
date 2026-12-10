/**
 * describeChangelog — CHANGELOG-DESC-I18N-1: a key-shaped description ("lookup.
 * reordered") translates; a legacy Dutch literal, and an unknown-but-key-shaped
 * string, both render unchanged.
 */
import { describe, it, expect } from 'vitest'
import type { TFunction } from 'i18next'
import { describeChangelog } from './changelogDescription'

// Minimal key-echo t() stub: the dictionary value when present, else the key itself; no full i18n init needed.
const makeT = (dict: Record<string, string>) =>
  ((key: string) => dict[key] ?? key) as unknown as TFunction

// Checker stub over the same dictionary: a key exists when 'ns:key' is in the dict.
const makeI18n = (dict: Record<string, string>) => ({ exists: (key: string, o?: { ns?: string }) => `${o?.ns}:${key}` in dict })

describe('describeChangelog', () => {
  it('translates a known key-shaped description', () => {
    const dict = { 'common:changelogDescriptions.lookup.reordered': 'translated.lookup.reordered' }
    const t = makeT(dict)
    expect(describeChangelog('lookup.reordered', t, makeI18n(dict))).toBe('translated.lookup.reordered')
  })

  // HF-IDEMPOTENT-1: the two new contract descriptions resolve through the real i18n instance.
  it.each(['match.contract.adopted', 'match.contract.ambiguous'])('translates %s through the real i18n instance', async (desc) => {
    const { default: i18n } = await import('@/i18n')
    const copy = i18n.t(`changelogDescriptions.${desc}`, { ns: 'common', lng: 'en' })
    expect(copy).not.toContain('changelogDescriptions')
    expect(describeChangelog(desc, i18n.getFixedT('en') as unknown as TFunction, i18n)).toBe(copy)
  })

  // SM-WRITE-STEPS-ACTION-RULE-1 (BE ff844ce90): the five Shiftmanager write-step audit keys resolve in en and nl.
  it.each([
    'sm_employee_update.blocked', 'sm_employee_update.forced_despite_warning', 'sm_employee_update.allowed_leaving',
    'sm_employee_create.blocked', 'sm_employee_create.forced_despite_warning',
  ])('translates the audit key %s through the real i18n instance (en and nl)', async (desc) => {
    const { default: i18n } = await import('@/i18n')
    for (const lng of ['en', 'nl']) {
      const copy = i18n.t(`changelogDescriptions.${desc}`, { ns: 'common', lng })
      expect(copy).not.toContain('changelogDescriptions')
      expect(describeChangelog(desc, i18n.getFixedT(lng) as unknown as TFunction, i18n)).toBe(copy)
    }
  })

  // HF-WRITE-STEPS-ACTION-RULE-1 (BE chain two e067e3629): the nine HelloFlex write-step audit keys resolve in en and nl
  // (CandidateSyncGate logs candidate id + popup code only; the sentence never names a person).
  it.each([
    'hf_candidate_ensure.blocked', 'hf_candidate_ensure.forced_despite_warning',
    'hf_candidate_update.blocked', 'hf_candidate_update.forced_despite_warning',
    'hf_candidate_deactivate.blocked', 'hf_candidate_deactivate.forced_despite_warning', 'hf_candidate_deactivate.allowed_leaving',
    'hf_entity_patch.blocked', 'hf_entity_patch.forced_despite_warning',
  ])('translates the HelloFlex audit key %s through the real i18n instance (en and nl)', async (desc) => {
    const { default: i18n } = await import('@/i18n')
    for (const lng of ['en', 'nl']) {
      const copy = i18n.t(`changelogDescriptions.${desc}`, { ns: 'common', lng })
      expect(copy).not.toContain('changelogDescriptions')
      expect(copy).toContain('HelloFlex')
      expect(describeChangelog(desc, i18n.getFixedT(lng) as unknown as TFunction, i18n)).toBe(copy)
    }
  })

  it('leaves a legacy Dutch literal unchanged', () => {
    const t = makeT({})
    expect(describeChangelog('Dossier geopend', t, makeI18n({}))).toBe('Dossier geopend')
  })

  it('leaves an unknown key-shaped description unchanged (no matching translation)', () => {
    const t = makeT({})
    expect(describeChangelog('some.unmapped_key', t, makeI18n({}))).toBe('some.unmapped_key')
  })

  it('passes through null/undefined', () => {
    const t = makeT({})
    expect(describeChangelog(null, t, makeI18n({}))).toBeNull()
    expect(describeChangelog(undefined, t, makeI18n({}))).toBeUndefined()
  })

  it('does not treat a plain sentence (no dot) as a key', () => {
    const t = makeT({})
    expect(describeChangelog('PDOK-geocode aangevraagd', t, makeI18n({}))).toBe('PDOK-geocode aangevraagd')
  })
})
