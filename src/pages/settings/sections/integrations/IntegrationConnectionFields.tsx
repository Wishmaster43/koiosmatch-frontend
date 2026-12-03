/**
 * IntegrationConnectionFields: the field list of the connection card (text, select,
 * toggle and write-only secret inputs), driven by the per-connector FIELD_SPEC.
 * Extracted render-identical from IntegrationConnectionCard (size split).
 */
import type { ReactNode } from 'react'
import Button from '@/components/ui/Button'
import Toggle from '@/components/ui/Toggle'
import SelectMenu from '@/components/ui/SelectMenu'
import FieldNotice from '@/components/ui/FieldNotice'
import SecretRevealField from '@/components/ui/SecretRevealField'
import { Caption, BodyText, GroupLabel, captionStyle } from '@/components/ui/typography'
import { fieldInputStyle } from '@/components/forms/fieldMetrics'
import type { FieldSpecEntry } from './connectionFieldSpec'
import type { SecretFieldKey, ShiftmanagerSettings } from './integrationsApi'
import type { SecretRevealState } from './useSecretReveal'

// A field's own dirty/value state for a secret: `undefined` = untouched (omit
// from the PUT body), a string = typed a new value, `null` = explicitly cleared.
export type SecretState = string | null | undefined

// A working copy of ANY connector's settings, loosely typed on purpose: the
// FIELD_SPEC below is the single source of truth for which keys actually apply
// to the current connector, so the component reads/writes through it rather
// than re-deriving connector-specific narrowing everywhere.
export interface WorkingSettings {
  two_way: boolean
  subdomain?: string | null
  base_url?: string | null
  client_id?: string | null
  environment?: 'uat' | 'live'
  has_api_key?: boolean
  has_client_secret?: boolean
  company?: string | null
  has_auth_token?: boolean
  connected_as: string | null
  // SM-SYNC-STAMP-1: Shiftmanager's read-only row state, shown by the card, never a field.
  active?: boolean
  last_synced_at?: string | null
  // SM-CARD-VISIBLE-1: read-only faces of the stored secrets (the last four characters, writers only) and the
  // persisted per-block test results; never fields, never sent back (the PUT body is built from the spec keys only).
  api_key_hint?: string | null
  auth_token_hint?: string | null
  client_secret_hint?: string | null
  tests?: ShiftmanagerSettings['tests']
}

// SECRET-REVEAL-1: what the card hands a secret field to show the value on request; undefined = no eye.
export type SecretRevealProps = SecretRevealState & { onReveal: () => void; onHide: () => void }

// Field-label identity from the typography atom (stijlfabriek clause) — layout only here.
const labelStyle = { ...captionStyle, marginBottom: 4, display: 'block' as const }

// The single secret-field UI (state line, the masked face with the eye, password input + clear ghost button),
// shared by every connector's api_key/client_secret row.
function SecretField({ fieldKey, hasSecret, hint, reveal, value, onChange, t }: {
  fieldKey: 'api_key' | 'client_id' | 'client_secret' | 'auth_token'
  hasSecret: boolean
  // The last four characters the server exposes to a writer (SM-CARD-VISIBLE-1); null = none.
  hint?: string | null
  // The reveal state and actions (SECRET-REVEAL-1); undefined = no eye (no permission, or a GET without hints).
  reveal?: SecretRevealProps
  value: SecretState
  onChange: (v: SecretState) => void
  t: (k: string, o?: Record<string, unknown>) => string
}) {
  const labelKey = fieldKey === 'client_secret' ? 'clientSecret' : fieldKey === 'auth_token' ? 'authToken' : 'apiKey'
  const inputId = `integration-secret-${fieldKey}`
  // Stable id of the state line so the input can point at it (aria-describedby).
  const stateId = `${inputId}-state`
  return (
    <div>
      <label htmlFor={inputId} style={labelStyle}>{t(`integrations.connection.${labelKey}`)}</label>
      {/* Pending clear is a visible, undoable intent — not a silent state flip. */}
      {value === null ? (
        <Caption id={stateId} style={{ color: 'var(--color-danger-text)' }}>{t('integrations.connection.secretPendingClear')}</Caption>
      ) : (
        <Caption id={stateId}>{hasSecret ? t('integrations.connection.secretSet') : t('integrations.connection.secretNotSet')}</Caption>
      )}
      {/* SECRET-REVEAL-1: the masked face with the eye, only while a secret is stored, no clear is pending and the card allows a reveal. */}
      {hasSecret && value !== null && reveal && (
        <div style={{ marginTop: 4 }}>
          <SecretRevealField
            maskedText={hint ? t('integrations.connection.secret.masked', { last4: hint }) : t('integrations.connection.secret.maskedPlain')}
            value={reveal.value} loading={reveal.loading} error={reveal.error} onReveal={reveal.onReveal} onHide={reveal.onHide}
            revealLabel={t('integrations.connection.secret.reveal')} hideLabel={t('integrations.connection.secret.hide')} />
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
        <input id={inputId} aria-describedby={stateId} type="password" autoComplete="new-password"
          value={value === null ? '' : (value ?? '')}
          placeholder={t('integrations.connection.secretPlaceholder')}
          onChange={(e) => onChange(e.target.value)}
          style={fieldInputStyle} />
        {value === null ? (
          <Button variant="ghost" onClick={() => onChange(undefined)}>{t('integrations.connection.undoClear')}</Button>
        ) : hasSecret ? (
          <Button variant="ghost" onClick={() => onChange(null)}>{t('integrations.connection.clearSecret')}</Button>
        ) : null}
      </div>
    </div>
  )
}

// Renders the visible field list, inserting a GroupLabel + optional hint once
// before a group's first field — but ONLY once SM-CREDS-2 has landed
// (`hasGroups`); before that, a grouped field (api_key today) renders plain,
// exactly as it always has, so the old-shape face never shifts by a pixel.
// SM-TEST-PER-BLOCK-1: `groupFooter` renders once after a group's LAST field (the group's own test button).
export type FieldGroupId = NonNullable<FieldSpecEntry['group']>['id']

function renderFieldsWithGroups(
  fields: FieldSpecEntry[],
  hasGroups: boolean,
  t: (k: string) => string,
  renderField: (f: FieldSpecEntry) => ReactNode,
  groupFooter?: (groupId: FieldGroupId) => ReactNode,
) {
  let lastGroupId: string | undefined
  const nodes: ReactNode[] = []
  fields.forEach((field, i) => {
    const groupId = hasGroups ? field.group?.id : undefined
    if (groupId && groupId !== lastGroupId) {
      nodes.push(
        <div key={`group-${groupId}`} style={{ marginTop: lastGroupId ? 4 : 0 }}>
          <GroupLabel style={{ marginBottom: 4 }}>{t(field.group!.titleKey)}</GroupLabel>
          {field.group!.hintKey && <Caption as="p" style={{ marginTop: -2, marginBottom: 6 }}>{t(field.group!.hintKey)}</Caption>}
        </div>,
      )
    }
    lastGroupId = groupId
    nodes.push(renderField(field))
    // The footer closes the group: after this field when the next one belongs to another group (or is the last).
    const nextGroupId = hasGroups ? fields[i + 1]?.group?.id : undefined
    if (groupId && groupFooter && nextGroupId !== groupId) {
      nodes.push(<div key={`footer-${groupId}`}>{groupFooter(groupId)}</div>)
    }
  })
  return nodes
}

// The whole field list for the visible spec; the card owns the state, this only renders.
export default function IntegrationConnectionFields({ visibleSpec, hasGroups, settings, secrets, setField, setSecret, clientIdInvalid, t, groupFooter, secretReveal }: {
  visibleSpec: FieldSpecEntry[]
  hasGroups: boolean
  settings: WorkingSettings
  secrets: Record<string, SecretState>
  setField: (patch: Partial<WorkingSettings>) => void
  setSecret: (key: string, v: SecretState) => void
  clientIdInvalid: boolean
  t: (k: string, o?: Record<string, unknown>) => string
  // Rendered once under each credential group (the group's own test action); undefined = no footer.
  groupFooter?: (groupId: FieldGroupId) => ReactNode
  // SECRET-REVEAL-1: the eye of one secret field, decided by the card (permission + hint key present); undefined = none.
  secretReveal?: (key: SecretFieldKey) => SecretRevealProps | undefined
}) {
  return <>{renderFieldsWithGroups(visibleSpec, hasGroups, t, (field) => {
          if (field.kind === 'toggle') {
            return (
              <div key={field.key} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Toggle checked={!!settings.two_way} onChange={(v) => setField({ two_way: v })} ariaLabel={t('integrations.connection.twoWay')} />
                <div>
                  <BodyText>{t('integrations.connection.twoWay')}</BodyText>
                  <Caption>{t('integrations.connection.twoWayHint')}</Caption>
                </div>
              </div>
            )
          }
          if (field.kind === 'text') {
            const labelKey = field.key === 'base_url' ? 'baseUrl'
              : field.key === 'subdomain' ? 'subdomain'
                : field.key === 'company' ? 'company' : 'clientId'
            const val = (settings as unknown as Record<string, unknown>)[field.key]
            // The help or error text an input points at: the client-id notice only while it shows, the subdomain hint always.
            const describedBy = field.key === 'client_id' && clientIdInvalid ? `integration-${field.key}-notice`
              : field.key === 'subdomain' ? `integration-${field.key}-hint` : undefined
            return (
              <div key={field.key}>
                <label htmlFor={`integration-${field.key}`} style={labelStyle}>{t(`integrations.connection.${labelKey}`)}</label>
                <input id={`integration-${field.key}`} aria-invalid={field.key === 'client_id' && clientIdInvalid ? true : undefined}
                  aria-describedby={describedBy} value={typeof val === 'string' ? val : ''}
                  onChange={(e) => setField({ [field.key]: e.target.value } as Partial<WorkingSettings>)}
                  style={fieldInputStyle} />
                {field.key === 'client_id' && clientIdInvalid && (
                  <div id={`integration-${field.key}-notice`}><FieldNotice text={t('integrations.connection.clientIdInvalid')} /></div>
                )}
                {field.key === 'subdomain' && (
                  <Caption as="p" id={`integration-${field.key}-hint`} style={{ marginTop: 4 }}>{t('integrations.connection.subdomainHint')}</Caption>
                )}
              </div>
            )
          }
          if (field.kind === 'select') {
            // Only `environment` is a select field today (helloflex uat/live).
            return (
              <div key={field.key}>
                <label id="integration-environment-label" style={labelStyle}>{t('integrations.connection.environment')}</label>
                {/* DROPDOWN-CLEAR-1: exactly two valid values (uat/live) and the BE in-rule
                    refuses an empty environment, so a cleared value could never be saved. */}
                <SelectMenu
                  clearable={false}
                  aria-labelledby="integration-environment-label"
                  value={settings.environment ?? 'uat'}
                  onChange={(v) => setField({ environment: v as 'uat' | 'live' })}
                  options={[
                    { value: 'uat', label: t('integrations.connection.envUat') },
                    { value: 'live', label: t('integrations.connection.envLive') },
                  ]}
                />
              </div>
            )
          }
          // Secret field (api_key / client_secret / auth_token); its hint rides on the GET as `<key>_hint`.
          const secretKey = field.key as SecretFieldKey
          const hasKey = field.key === 'client_secret' ? 'has_client_secret'
            : field.key === 'auth_token' ? 'has_auth_token' : 'has_api_key'
          return (
            <SecretField key={field.key}
              fieldKey={secretKey}
              hasSecret={!!(settings as unknown as Record<string, unknown>)[hasKey]}
              hint={(settings as unknown as Record<string, unknown>)[`${secretKey}_hint`] as string | null | undefined}
              reveal={secretReveal?.(secretKey)}
              value={secrets[field.key]}
              onChange={(v) => setSecret(field.key, v)}
              t={t} />
          )
        }, groupFooter)}</>
}
