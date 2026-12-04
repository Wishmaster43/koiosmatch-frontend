/**
 * sm_employee_update — WORKFLOW-STORED-DUTCH-VALUES-2 (BE ff844ce90): the target_status field
 * offers English option VALUES only; the BE resolves the Shiftmanager wire word itself. Every
 * value carries a label under workflows:fieldOptions in nl and en, so the builder never shows a
 * raw token (the other locales are guarded by the i18n parity suite).
 */
import { describe, it, expect } from 'vitest'
import mod from './sm_employee_update'
import nl from '@/i18n/locales/nl/workflows.json'
import en from '@/i18n/locales/en/workflows.json'

// The field as the registry declares it; the test fails loudly when the key moves.
const field = (mod.schema as Array<{ key: string; options?: unknown[] }>).find(f => f.key === 'target_status')

describe('sm_employee_update · target_status option values (WORKFLOW-STORED-DUTCH-VALUES-2)', () => {
  it('offers exactly the seven English contract values, in the BE order', () => {
    expect(field?.options).toEqual(['active', 'inactive', 'new', 'deregistered', 'deleted', 'external', 'follow_candidate_status'])
  })

  it('carries no legacy Dutch value any more (the BE still reads a stored one as its English key)', () => {
    for (const legacy of ['actief', 'nietactief', 'nieuw', 'uitgeschreven', 'verwijderd', 'extern']) {
      expect(field?.options).not.toContain(legacy)
    }
  })

  it('has a fieldOptions label for every value in nl and en', () => {
    const nlOptions = (nl as { fieldOptions: Record<string, string> }).fieldOptions
    const enOptions = (en as { fieldOptions: Record<string, string> }).fieldOptions
    for (const value of field?.options as string[]) {
      expect(nlOptions[value], `nl fieldOptions.${value}`).toBeTruthy()
      expect(enOptions[value], `en fieldOptions.${value}`).toBeTruthy()
    }
  })
})
