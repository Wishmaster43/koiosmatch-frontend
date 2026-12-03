import { describe, it, expect } from 'vitest'
import { mapCandidate } from './mapCandidate'

describe('mapCandidate — name', () => {
  it('prefers name, falls back to full_name, first/last, then ?', () => {
    expect(mapCandidate({ name: 'A B' }).name).toBe('A B')
    expect(mapCandidate({ full_name: 'C D' }).name).toBe('C D')
    expect(mapCandidate({ first_name: 'E', last_name: 'F' }).name).toBe('E F')
    expect(mapCandidate({ firstname: 'G', lastname: 'H' }).name).toBe('G H')
    expect(mapCandidate({}).name).toBe('?')
  })
})

// NAAMDELEN-1 (regression, 28-07): the header-edit pencil used to seed itself via
// name.split(' '), which assigns the last word as surname and drops the
// tussenvoegsel entirely — "Jan van der Berg" became firstname "Jan" / lastname
// "Berg", and saving wrote that back, destroying the tussenvoegsel for good.
// mapCandidate must expose the REAL first_name/middle_name/last_name so the
// header form never needs to guess.
describe('mapCandidate — name parts (NAAMDELEN-1 regression)', () => {
  it('maps first_name/middle_name/last_name, preserving a multi-word tussenvoegsel', () => {
    const r = mapCandidate({ name: 'Jan van der Berg', first_name: 'Jan', middle_name: 'van der', last_name: 'Berg' })
    expect(r.firstname).toBe('Jan')
    expect(r.middleName).toBe('van der')
    expect(r.lastname).toBe('Berg')
  })
  it('never derives the parts from name.split(\' \') when the API omits them', () => {
    const r = mapCandidate({ name: 'Jan van der Berg' })
    expect(r.firstname).toBe('')
    expect(r.middleName).toBe('')
    expect(r.lastname).toBe('')
  })
  it('falls back to the legacy flat firstname/lastname fields (no middle_name legacy source exists)', () => {
    const r = mapCandidate({ firstname: 'G', lastname: 'H' })
    expect(r.firstname).toBe('G')
    expect(r.lastname).toBe('H')
    expect(r.middleName).toBe('')
  })
})

describe('mapCandidate — candidateTypes (multi-value)', () => {
  it('keeps an array', () => {
    expect(mapCandidate({ candidate_types: ['on_call', 'freelance'] }).candidateTypes).toEqual(['on_call', 'freelance'])
  })
  it('wraps a single legacy field as an array', () => {
    expect(mapCandidate({ candidate_type: 'payroll' }).candidateTypes).toEqual(['payroll'])
  })
  it('normalises objects to value/id/name and drops falsy results', () => {
    // Note: a raw `null` item would crash (typeof null === 'object') — unrealistic
    // from the API, but a latent robustness gap in mapCandidate's normaliser.
    expect(mapCandidate({ candidate_types: [{ value: 'on_call' }, { id: 'x' }, { value: null }] }).candidateTypes)
      .toEqual(['on_call', 'x'])
  })
  it('defaults to an empty array', () => {
    expect(mapCandidate({}).candidateTypes).toEqual([])
  })
})

describe('mapCandidate — funnel flat fields (regression)', () => {
  it('maps funnel_type/label/color → stage/stageLabel/stageColor', () => {
    // eslint-disable-next-line no-restricted-syntax -- test fixture hex, not a UI colour
    const r = mapCandidate({ funnel_type: 'hired', funnel_label: 'Aangenomen', funnel_color: '#16A34A' })
    expect(r.stage).toBe('hired')
    expect(r.stageLabel).toBe('Aangenomen')
    // eslint-disable-next-line no-restricted-syntax -- test fixture hex, not a UI colour
    expect(r.stageColor).toBe('#16A34A')
  })
  it('null label/color when not in a procedure', () => {
    const r = mapCandidate({})
    expect(r.stage).toBe('')
    expect(r.stageLabel).toBeNull()
    expect(r.stageColor).toBeNull()
  })
})

describe('mapCandidate — owner', () => {
  it('reads the nested owner object', () => {
    const r = mapCandidate({ owner: { id: 7, name: 'Bente de Jong' } })
    expect(r.owner).toBe('Bente de Jong')
    expect(r.ownerId).toBe(7)
    expect(r.ownerInitials).toBe('BD')
  })
  it('falls back to flat owner_id / owner_name', () => {
    const r = mapCandidate({ owner_id: 3, owner_name: 'Kelly' })
    expect(r.owner).toBe('Kelly')
    expect(r.ownerId).toBe(3)
  })
})

describe('mapCandidate — documents size', () => {
  it('formats numeric bytes', () => {
    expect(mapCandidate({ documents: [{ name: 'cv.pdf', size: 44856 }] }).documents[0].size).toBe('44 KB')
    expect(mapCandidate({ documents: [{ size: 500 }] }).documents[0].size).toBe('500 B')
  })
  it('passes through an already-formatted string', () => {
    expect(mapCandidate({ documents: [{ size: '2.5 MB' }] }).documents[0].size).toBe('2.5 MB')
  })
})

describe('mapCandidate — relations newest-first', () => {
  it('sorts experiences newest first, current on top', () => {
    const r = mapCandidate({ experiences: [
      { id: 1, start_date: '2020-01-01', end_date: '2021-01-01' },
      { id: 2, start_date: '2022-01-01', current: true },
      { id: 3, start_date: '2019-01-01', end_date: '2019-06-01' },
    ] })
    expect(r.experiences.map(e => e.id)).toEqual([2, 1, 3])
  })
})

describe('mapCandidate — phone / mobile split (BE 2026-07-20)', () => {
  it('maps phone and mobile as independent fields (no more merging)', () => {
    const r = mapCandidate({ phone: '0301234567', mobile: '0612345678' })
    expect(r.phone).toBe('0301234567')
    expect(r.mobile).toBe('0612345678')
  })
  it('defaults each to "-" independently when absent (mobile no longer falls back into phone)', () => {
    expect(mapCandidate({ phone: '0301234567' }).mobile).toBe('-')
    expect(mapCandidate({ mobile: '0612345678' }).phone).toBe('-')
    expect(mapCandidate({}).phone).toBe('-')
    expect(mapCandidate({}).mobile).toBe('-')
  })
})

describe('mapCandidate — address_line_2 (second address line)', () => {
  it('maps address_line_2 when present', () => {
    const r = mapCandidate({ address_line_2: 'Appartement 5' })
    expect(r.addressLine2).toBe('Appartement 5')
  })
  it('defaults to empty string when absent', () => {
    expect(mapCandidate({}).addressLine2).toBe('')
  })
  it('defaults to empty string when null', () => {
    expect(mapCandidate({ address_line_2: null }).addressLine2).toBe('')
  })
})

describe('mapCandidate — pools / consent / address', () => {
  it('normalises pools (object passthrough, string → {name})', () => {
    expect(mapCandidate({ pools: [{ id: 1, name: 'Zorg' }, 'Flex'] }).pools)
      .toEqual([{ id: 1, name: 'Zorg' }, { name: 'Flex' }])
  })
  // CONSENT-TRISTATE-FE-1 (K-008): a missing channel flag is "not asked" (null), never a grant.
  it('consent: wa/email default to null (not asked), newsletter opt-out; reads nested consent', () => {
    expect(mapCandidate({}).consent.whatsapp_opt_in).toBeNull()
    expect(mapCandidate({}).consent.email_opt_in).toBeNull()
    expect(mapCandidate({ consent: { whatsapp_opt_in: null } }).consent.whatsapp_opt_in).toBeNull()
    expect(mapCandidate({ consent: { whatsapp_opt_in: true } }).consent.whatsapp_opt_in).toBe(true)
    expect(mapCandidate({}).consent.newsletter_opt_in).toBe(false)
    expect(mapCandidate({ consent: { whatsapp_opt_in: false } }).consent.whatsapp_opt_in).toBe(false)
  })
  it('composes address from street+city, else address/city/-', () => {
    expect(mapCandidate({ street: 'Hoofdstraat 1', city: 'Utrecht' }).address).toBe('Hoofdstraat 1, Utrecht')
    expect(mapCandidate({ address: 'Amsterdam' }).address).toBe('Amsterdam')
    expect(mapCandidate({}).address).toBe('-')
  })
})

// AVG-RET-2 (Danny 22-07 punt 8): the retention deadline is derived server-side
// and comes back on GET /candidates/{id} — verify the mapper reads both the
// top-level retention_expires_at and the nested consent.retention_* pair, with
// defensive null-safety when the backend omits them (older payloads/dummy data).
describe('mapCandidate — retention (AVG-RET-2)', () => {
  it('maps the top-level retention deadline', () => {
    expect(mapCandidate({ retention_expires_at: '2027-01-01T00:00:00.000Z' }).retentionExpiresAt)
      .toBe('2027-01-01T00:00:00.000Z')
  })
  it('is null when the backend does not send a deadline', () => {
    expect(mapCandidate({}).retentionExpiresAt).toBeNull()
  })
  it('maps the nested consent.retention_opt_in / retention_consent_at pair', () => {
    const r = mapCandidate({ consent: { retention_opt_in: true, retention_consent_at: '2026-05-01T00:00:00.000Z' } })
    expect(r.consent.retentionOptIn).toBe(true)
    expect(r.consent.retentionConsentAt).toBe('2026-05-01T00:00:00.000Z')
  })
  it('defaults retentionOptIn to false and retentionConsentAt to null when absent', () => {
    const r = mapCandidate({})
    expect(r.consent.retentionOptIn).toBe(false)
    expect(r.consent.retentionConsentAt).toBeNull()
  })
})

// KOPPELINGEN-META-1 (backend commit 0375fa9): backoffice_links[] now carries
// linked_at/linked_by per system alongside the existing sync state — verify both
// shiftmanagerLink and helloflexLink resolve symmetrically from the same array.
describe('mapCandidate — backoffice links (KOPPELINGEN-META-1)', () => {
  it('maps a linked Shiftmanager entry, including linked_at/linked_by', () => {
    const r = mapCandidate({
      backoffice_links: [
        {
          system: 'shiftmanager', status: 'linked', external_id: '428',
          last_synced_at: '2026-07-18T09:00:00Z',
          linked_at: '2026-07-10T08:00:00Z', linked_by: { id: 7, name: 'Bente de Jong' },
        },
      ],
    })
    expect(r.shiftmanagerLink).toEqual({
      status: 'linked', externalId: '428', lastError: null, lastSyncedAt: '2026-07-18T09:00:00Z',
      linkedAt: '2026-07-10T08:00:00Z', linkedBy: { id: 7, name: 'Bente de Jong' }, openClaim: false,
    })
  })

  it('maps a failed HelloFlex entry with last_error and a null linked_by', () => {
    const r = mapCandidate({
      backoffice_links: [
        {
          system: 'helloflex', status: 'failed', external_id: null,
          last_error: 'HelloFlex-credentials ontbreken (Settings → Integraties)',
          linked_at: null, linked_by: null,
        },
      ],
    })
    expect(r.helloflexLink).toEqual({
      status: 'failed', externalId: null,
      lastError: 'HelloFlex-credentials ontbreken (Settings → Integraties)',
      lastSyncedAt: null, linkedAt: null, linkedBy: null, openClaim: false,
    })
  })

  it('is null for a system the tenant never attempted', () => {
    const r = mapCandidate({ backoffice_links: [{ system: 'shiftmanager', status: 'linked', external_id: '1' }] })
    expect(r.helloflexLink).toBeNull()
  })

  it('is null for both systems when backoffice_links is absent', () => {
    const r = mapCandidate({})
    expect(r.shiftmanagerLink).toBeNull()
    expect(r.helloflexLink).toBeNull()
  })
})

// CAND-PDOK-GEOCODE-META-1 (backend r8450): the `geocode` block records when/by
// whom the last geocode was requested, and when the coordinates were last
// written — verify the mapper reads it null-safely (older payloads omit it).
describe('mapCandidate — geocode provenance (CAND-PDOK-GEOCODE-META-1)', () => {
  it('maps the full geocode block', () => {
    const r = mapCandidate({
      geocode: { requested_at: '2026-07-20T08:00:00Z', requested_by: 'Bente de Jong', updated_at: '2026-07-20T08:00:05Z' },
    })
    expect(r.geocode).toEqual({
      requestedAt: '2026-07-20T08:00:00Z', requestedBy: 'Bente de Jong', updatedAt: '2026-07-20T08:00:05Z',
    })
  })
  it('null-safes individual missing fields inside the block', () => {
    const r = mapCandidate({ geocode: { updated_at: '2026-07-20T08:00:05Z' } })
    expect(r.geocode).toEqual({ requestedAt: null, requestedBy: null, updatedAt: '2026-07-20T08:00:05Z' })
  })
  it('is null when the backend omits the block entirely', () => {
    expect(mapCandidate({}).geocode).toBeNull()
  })
})

// CREATED-BY-SOURCE-1 (Danny: "wil ik ook zien aangemaakt door wie en de bron") —
// the Statistieken tab needs both fields; verify the mapper actually forwards them.
describe('mapCandidate — createdBy / source (CREATED-BY-SOURCE-1)', () => {
  it('maps the created_by {id,name} object', () => {
    const r = mapCandidate({ created_by: { id: 7, name: 'Bente de Jong' } })
    expect(r.createdBy).toEqual({ id: 7, name: 'Bente de Jong' })
  })
  it('is null on a legacy row without a stamped creator', () => {
    expect(mapCandidate({}).createdBy).toBeNull()
  })
  it('maps the acquisition source', () => {
    expect(mapCandidate({ source: 'indeed' }).source).toBe('indeed')
  })
  it('is null when no source was recorded', () => {
    expect(mapCandidate({}).source).toBeNull()
  })
})

// BANK-1 (Danny 2026-08-09): the private (salary) bank account arrives at the
// TOP level of the DETAIL resource only — the list deliberately omits both
// fields (measured live), so the mapper must degrade to '' instead of undefined.
describe('mapCandidate — private bank account (BANK-1)', () => {
  it('maps the top-level iban + account_holder_name from the detail record', () => {
    const r = mapCandidate({ iban: 'NL91ABNA0417164300', account_holder_name: 'Jan Jansen' })
    expect(r.iban).toBe('NL91ABNA0417164300')
    expect(r.accountHolderName).toBe('Jan Jansen')
  })
  it('falls back to empty strings on a list row, which never carries them', () => {
    const r = mapCandidate({})
    expect(r.iban).toBe('')
    expect(r.accountHolderName).toBe('')
  })
  it('keeps the BUSINESS account separate, under the freelance/zzp block', () => {
    const r = mapCandidate({ freelance: { iban: 'NL91ABNA0417164300', account_holder_name: 'Zorg B.V.' } })
    expect(r.zzp.account_holder_name).toBe('Zorg B.V.')
    expect(r.iban).toBe('')
  })
})

// AVG-RET-2-TAAL-1: preferred_language maps to preferredLanguage; null/absent = '' (agency default).
describe('mapCandidate · preferredLanguage', () => {
  it('maps the code and collapses null/absent to the empty agency-default value', () => {
    expect(mapCandidate({ id: 'c1', preferred_language: 'pl' }).preferredLanguage).toBe('pl')
    expect(mapCandidate({ id: 'c2', preferred_language: null }).preferredLanguage).toBe('')
    expect(mapCandidate({ id: 'c3' }).preferredLanguage).toBe('')
  })
})

// S1 K-266/K-267: the new koios_ai_advice cache — present (detail shape), null and absent.
describe('mapCandidate · koiosAiAdvice', () => {
  it('maps the full detail block (verdict/score/text/language/generatedAt/runId)', () => {
    const r = mapCandidate({
      id: 'c1',
      koios_ai_advice: { verdict: 'next_step', score: 72, text: 'Reach out.', language: 'nl', generated_at: '2026-09-01T10:00:00Z', run_id: 'run-1' },
    })
    expect(r.koiosAiAdvice).toEqual({
      verdict: 'next_step', score: 72, text: 'Reach out.', language: 'nl', generatedAt: '2026-09-01T10:00:00Z', runId: 'run-1',
    })
  })
  it('maps a compact list row (verdict/score only) without inventing the detail fields', () => {
    const r = mapCandidate({ id: 'c2', koios_ai_advice: { verdict: 'next_step', score: 40 } })
    expect(r.koiosAiAdvice).toEqual({ verdict: 'next_step', score: 40, text: null, language: null, generatedAt: null, runId: null })
  })
  it('stays null when the backend sends an explicit null', () => {
    expect(mapCandidate({ id: 'c3', koios_ai_advice: null }).koiosAiAdvice).toBeNull()
  })
  it('stays null when the key is absent entirely', () => {
    expect(mapCandidate({ id: 'c4' }).koiosAiAdvice).toBeNull()
  })
})
