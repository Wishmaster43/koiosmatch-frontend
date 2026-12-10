import { describe, it, expect } from 'vitest'
import type { TFunction } from 'i18next'
import { stepReasonLabel, stepBlockedCodes, STEP_REASON_CODES } from './stepReason'
import nl from '@/i18n/locales/nl/reports.json'
import en from '@/i18n/locales/en/reports.json'
import de from '@/i18n/locales/de/reports.json'
import fr from '@/i18n/locales/fr/reports.json'
import es from '@/i18n/locales/es/reports.json'
import it_ from '@/i18n/locales/it/reports.json'
import pt from '@/i18n/locales/pt/reports.json'

// Minimal t() stub mirroring runReason.test.ts — echoes the key so a known-code call is verifiable.
const mockT = ((key: string) => key) as TFunction

describe('stepReasonLabel', () => {
  it('resolves a known code to its i18n key', () => {
    expect(stepReasonLabel('nothing_created', mockT)).toBe('runs.stepReasons.nothing_created')
    expect(stepReasonLabel('retention_link_unsupported', mockT)).toBe('runs.stepReasons.retention_link_unsupported')
  })

  it('resolves the E1 planning skip codes (branch scope, no shift matched) instead of leaving a raw code', () => {
    expect(stepReasonLabel('candidate_not_visible', mockT)).toBe('runs.stepReasons.candidate_not_visible')
    expect(stepReasonLabel('shift_not_visible', mockT)).toBe('runs.stepReasons.shift_not_visible')
    expect(stepReasonLabel('planning_no_shift_matched', mockT)).toBe('runs.stepReasons.planning_no_shift_matched')
  })

  it('resolves the archived skip code (ARCHIVED-AUTOMATION-MAIL-1)', () => {
    expect(stepReasonLabel('archived', mockT)).toBe('runs.stepReasons.archived')
  })

  it('resolves the HF-WORKFLOWS-1 contract-send and employer-link skip codes instead of leaving a raw code', () => {
    for (const code of ['helloflex_candidate_unlinked', 'contract_in_flight', 'contracts_disabled', 'helloflex_cost_center_code_missing']) {
      expect(stepReasonLabel(code, mockT)).toBe(`runs.stepReasons.${code}`)
    }
  })

  it('resolves the HF-WRITE-STEPS-ACTION-RULE-1 skip code next to its Shiftmanager twin', () => {
    expect(stepReasonLabel('hf_refused_by_rule', mockT)).toBe('runs.stepReasons.hf_refused_by_rule')
    expect(stepReasonLabel('sm_refused_by_rule', mockT)).toBe('runs.stepReasons.sm_refused_by_rule')
  })

  it('returns null for an unknown code, so the caller keeps the server sentence (never a raw code)', () => {
    expect(stepReasonLabel('some_future_reason', mockT)).toBeNull()
  })

  it('returns null for a missing reason (a step that did its job)', () => {
    expect(stepReasonLabel(null, mockT)).toBeNull()
    expect(stepReasonLabel(undefined, mockT)).toBeNull()
    expect(stepReasonLabel('', mockT)).toBeNull()
  })

  it('has a translated sentence for every code in all seven locales, without an em dash (§5)', () => {
    // 20 engine codes + the three E1 planning skip codes (BE WAVE2-HIGH-PRIVACY-SCOPE-1) + archived
    // + the 20 HelloFlex entity-sync codes (BE HF-ENTITY-SYNC-1a D-M1b/D-M3b)
    // + the 19 HelloFlex contract-send, employer-link and inbound start-node codes (BE HF-WORKFLOWS-1)
    // + hf_refused_by_rule (BE HF-WRITE-STEPS-ACTION-RULE-1, chain two e067e3629).
    expect(STEP_REASON_CODES).toHaveLength(66)
    for (const [lc, json] of Object.entries({ nl, en, de, fr, es, it: it_, pt })) {
      const labels = (json as { runs: { stepReasons: Record<string, string> } }).runs.stepReasons
      for (const code of STEP_REASON_CODES) {
        expect(typeof labels[code], `${lc}.${code}`).toBe('string')
        expect(labels[code], `${lc}.${code}`).not.toContain('—')
      }
    }
  })
})

describe('stepBlockedCodes', () => {
  it('reads the refusal codes off the trailing suffix', () => {
    expect(stepBlockedCodes({ reason: 'action_rule_blocked', message: 'Blocked' })).toEqual([])
    expect(stepBlockedCodes({ reason: 'applications_all_blocked', message: 'x (P3)' })).toEqual(['P3'])
    expect(stepBlockedCodes({ reason: 'action_rule_blocked', message: 'x (P3, P5)' })).toEqual(['P3', 'P5'])
    expect(stepBlockedCodes({ reason: 'action_rule_blocked', message: 'plain', error: 'y (P2)' })).toEqual(['P2'])
    expect(stepBlockedCodes({ reason: 'no_phone', message: 'x (P3)' })).toEqual([])
  })
})
