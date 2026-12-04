/**
 * FieldInput — the workflow config-panel field dispatcher: one form control per
 * schema `field.type`. The plain inline controls (boolean/multiselect/select/
 * textarea/keyvalue/text/number/date) live here; the data-fetching + nested
 * builders (agent/faq/webhook pickers, filters) are delegated to `./fieldControls/`.
 * Extracted from WorkflowCanvasEditor.
 */
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WorkflowField, EdgeFilters, WorkflowVarGroup } from '@/types/workflow'
import { FaqSelectField } from './fieldControls/FaqSelectField'
import { WebhookSelectField } from './fieldControls/WebhookSelectField'
import { LookupSelectField } from './fieldControls/LookupSelectField'
import { WorkflowSelectField } from './fieldControls/WorkflowSelectField'
import { WhatsappPhoneNumberField } from './fieldControls/WhatsappPhoneNumberField'
import { FiltersField } from './fieldControls/FiltersField'
import { OrderedListField } from './fieldControls/OrderedListField'
import { InstructionListField } from './fieldControls/InstructionListField'
import type { InstructionOutputField } from './filterFieldCatalog'
import type { OnChange } from './fieldControls/types'
import { KeyValueField, RowRemoveButton } from './groupKeyValueFields'
import { FunctionMatrixField } from './fieldControls/FunctionMatrixField'
import { TextExpandControl } from './fieldControls/TextExpandControl'
import { TextFieldWithVars } from './VariablePicker'
import { fieldLabel, fieldPlaceholder, optionLabel } from './moduleI18n'
import WhatsappTemplateField from './WhatsappTemplateField'
import MultiSelectField from './MultiSelectField'
// Danny 08-08 (§4): the house searchable combobox replaces the bare native
// <select> for the generic 'select' field type below.
import CreatableSelect from '@/components/ui/CreatableSelect'
import DrawerAddButton from '@/components/drawer/DrawerAddButton'
// HUISSTIJL-1: the ONE toggle-switch implementation — replaces the hand-rolled
// track+thumb <button> the 'boolean' field used to paint itself.
import Toggle from '@/components/ui/Toggle'
import { TranslationsField } from './TranslationsField'
import { PANEL_INPUT_STYLE } from './panelInputStyle'
// D8 fake-affordance fix: a registry field that only describes fixed module
// behaviour (no real effect) renders as a read-only note, never an editable input.
import CalloutBox from '@/components/ui/CalloutBox'

// Dispatches one schema field type to its control; the data-fetching/nested field types delegate to fieldControls, this file only holds the plain inline ones (see the module doc above).
// Plain panel textarea + the enlarge popup (Danny 31-08). Kept beside FieldInput so
// every 'textarea' field (without variables) shares one implementation.
export function ExpandableTextarea({ field, value, onChange }: { field: WorkflowField; value?: unknown; onChange: OnChange }) {
  const { t, i18n } = useTranslation('workflows')
  const [expanded, setExpanded] = useState(false)
  return (
    <div style={{ position: 'relative' }}>
      <textarea value={(value as string) || ''} placeholder={fieldPlaceholder(t, i18n, field.placeholder)} aria-label={fieldLabel(t, i18n, field.label)}
        onChange={e => onChange(field.key, e.target.value)}
        rows={4}
        style={{ width: '100%', padding: '7px 30px 7px 9px', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, color: 'var(--text)', background: 'var(--surface)', outline: 'none', boxSizing: 'border-box', fontFamily: 'monospace', resize: 'vertical' }}
        onFocus={e => (e.target.style.borderColor = 'var(--color-primary)')}
        onBlur={e  => (e.target.style.borderColor = 'var(--border)')} />
      <TextExpandControl label={fieldLabel(t, i18n, field.label)} expandLabel={t('fields.textExpand')}
        value={(value as string) || ''} onChange={next => onChange(field.key, next)}
        expanded={expanded} onExpand={() => setExpanded(true)} onClose={() => setExpanded(false)}
        style={{ position: 'absolute', top: 4, right: 4 }} />
    </div>
  )
}

export function FieldInput({ field, value, onChange, variables, config, instructionOutputFields }: {
  field: WorkflowField; value?: unknown; onChange: OnChange; variables?: WorkflowVarGroup[]
  config?: Record<string, unknown>
  // INTERVIEW-WORKFLOW-1 CMBE delta: the server-served output_field allow-list for
  // the 'instruction_list' field type only; every other field type ignores it.
  instructionOutputFields?: InstructionOutputField[]
}) {
  const { t, i18n } = useTranslation('workflows')
  // Called unconditionally (rules-of-hooks) even though only the 'select' branch
  // below uses it — CreatableSelect's trigger is a <button>, which a plain
  // aria-label cannot name the way a native <select> could; a sr-only span +
  // aria-labelledby names it instead (mirrors AvailabilityEditor/ReportsPage).
  const selectLabelId = useId()
  if (field.type === 'webhook_select') {
    return <WebhookSelectField value={value} onChange={onChange} fieldKey={field.key} />
  }
  if (field.type === 'filters') {
    return <FiltersField field={field} value={value as EdgeFilters | undefined} onChange={onChange} />
  }
  if (field.type === 'faq_select') {
    return <FaqSelectField value={value} onChange={onChange} fieldKey={field.key} />
  }
  if (field.type === 'lookup_select') {
    // field.placeholder overrides the generic "select…" copy for the clear/empty
    // option (VAC-CLEAR-1) — e.g. interview_start's "default from vacancy/application".
    return <LookupSelectField value={value} onChange={onChange} fieldKey={field.key} endpoint={String(field.endpoint ?? '')} valueKey={typeof field.valueKey === 'string' ? field.valueKey : undefined} responseKey={typeof field.responseKey === 'string' ? field.responseKey : undefined} emptyLabel={field.placeholder ? fieldPlaceholder(t, i18n, field.placeholder) : undefined}
      legacyValues={field.legacyValues && typeof field.legacyValues === 'object' ? field.legacyValues as Record<string, string> : undefined} />
  }
  if (field.type === 'whatsapp_phone_number') {
    // Reads the sibling `channel` field from the full node config to filter to
    // Coexistence-only sender numbers (CMBE K-193 fase 0).
    return <WhatsappPhoneNumberField value={value} onChange={onChange} fieldKey={field.key} endpoint={String(field.endpoint ?? '')} config={config} />
  }
  if (field.type === 'workflow') {
    // workflow_call's workflow_id picker (WF-RELATIONS-1): a searchable list of
    // this tenant's own workflows, fed by GET /workflows.
    return <WorkflowSelectField value={value} onChange={onChange} fieldKey={field.key} />
  }
  if (field.type === 'whatsapp_template') {
    // Needs the full node config (not just this field's own value) to read the
    // sibling header_variables/variables/language keys it also writes to.
    return <WhatsappTemplateField value={value} onChange={onChange} config={config} variables={variables ?? []} />
  }
  if (field.type === 'boolean') {
    // Unset config falls back to the schema default — the toggle must paint what
    // the ENGINE will do (dry_run defaults ON server-side; showing "Uit" on a
    // fresh node would read as live writes while the engine dry-runs).
    const on = !!(value ?? field.default)
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Toggle checked={on} onChange={v => onChange(field.key, v)} ariaLabel={fieldLabel(t, i18n, field.label) || field.key} />
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{on ? t('fields.boolOn') : t('fields.boolOff')}</span>
      </div>
    )
  }
  if (field.type === 'multiselect') {
    // WF-MULTISELECT-1 (Danny 23-07): searchable multi-select — tenant lookups via
    // `source` (statussen/fases/contractvormen), static options, or free entry (Plaats).
    return <MultiSelectField field={field} value={value} onChange={onChange} />
  }
  if (field.type === 'select') {
    // Normalise both accepted option shapes (a plain string or {value,label});
    // a leading blank entry is kept ONLY when the schema has no default — same
    // condition the native <select>'s own placeholder <option> used.
    const options = (field.options ?? []).map(o => {
      const val = typeof o === 'object' ? o.value : o
      const lbl = typeof o === 'object' ? o.label : o
      return { value: String(val), label: optionLabel(t, i18n, lbl as string) }
    })
    // A stored value outside the schema's current option set (a legacy Dutch spelling the BE still
    // reads, WORKFLOW-STORED-DUTCH-VALUES-1) stays visible and selectable under its own fieldOptions
    // label instead of a raw token; picking any other option replaces it with the contract value.
    const stored = typeof value === 'string' && value !== '' ? value : null
    const withStored = stored !== null && !options.some(o => o.value === stored)
      ? [...options, { value: stored, label: optionLabel(t, i18n, stored) }]
      : options
    const withPlaceholder = field.default == null
      ? [{ value: '', label: t('fields.selectPlaceholder') }, ...withStored]
      : withStored
    return (
      <>
        <span id={selectLabelId} className="sr-only">{fieldLabel(t, i18n, field.label)}</span>
        <CreatableSelect value={(value ?? field.default ?? '') as string} onChange={v => onChange(field.key, v)}
          aria-labelledby={selectLabelId} allowCreate={false} options={withPlaceholder}
          placeholder={t('fields.selectPlaceholder')}
          style={{ width: '100%', padding: '7px 9px', fontSize: 13 }} />
      </>
    )
  }
  if (field.type === 'translations') {
    // 02-09: per-language message overrides (whatsapp_send/email_send's own
    // "Vertalingen" tab) — a dedicated multi-language sub-editor, not a plain control.
    return <TranslationsField field={field} value={value} onChange={onChange} config={config} />
  }
  if (field.type === 'textarea') {
    // Attach the variable picker when upstream modules expose fields to reference.
    if (variables?.length) {
      return <TextFieldWithVars field={field} value={value} onChange={onChange} variables={variables} multiline />
    }
    // Danny 31-08: a long prompt is unreadable in the small box — every panel
    // textarea carries an enlarge affordance opening the shared popup.
    return <ExpandableTextarea field={field} value={value} onChange={onChange} />
  }
  if (field.type === 'ordered_list') {
    // WA-SEND-FIELDS-2: WhatsAppSendModule's body_parameters — a positional
    // {{1}}, {{2}}, … list, so reordering matters (unlike 'keyvalue' below).
    return <OrderedListField value={value} onChange={onChange} fieldKey={field.key} />
  }
  if (field.type === 'instruction_list') {
    // INTERVIEW-WORKFLOW-1: ai_agent's `instructions` — a reorderable list of
    // rich-text AI-interview questions, each with an output-field mapping, a
    // required toggle and a per-row variable-insert/duplicate/delete menu.
    return <InstructionListField value={value} onChange={onChange} fieldKey={field.key} variables={variables} outputFields={instructionOutputFields} />
  }
  if (field.type === 'key_value') {
    // WA-SEND-FIELDS-2: a plain key->value record (see fieldControls' header
    // comment) — distinct from 'keyvalue' below, which persists a {name,value}[] array.
    return <KeyValueField value={value} onChange={onChange} fieldKey={field.key} suggestions={field.suggestions} />
  }
  if (field.type === 'function_matrix') {
    // shift_score's functie_matrix (OL:13 + AF:module-schema-reconcile-9) — a nested
    // record mapping position-name -> {primary: string[], secondary: string[]}.
    return <FunctionMatrixField value={value} onChange={onChange} fieldKey={field.key} />
  }
  if (field.type === 'help_text') {
    // D8: static behaviour description — nothing to type, nothing gets saved.
    return <CalloutBox variant="info">{fieldPlaceholder(t, i18n, field.placeholder)}</CalloutBox>
  }
  if (field.type === 'keyvalue') {
    const pairs = (Array.isArray(value) ? value : []) as Array<{ name?: string; value?: string }>
    const update = (i: number, k: 'name' | 'value', v: string) => onChange(field.key, pairs.map((p, j) => j === i ? { ...p, [k]: v } : p))
    const add    = () => onChange(field.key, [...pairs, { name: '', value: '' }])
    const remove = (i: number) => onChange(field.key, pairs.filter((_, j) => j !== i))
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {pairs.map((p, i) => (
          <div key={i} style={{ display: 'flex', gap: 4 }}>
            <input value={p.name} onChange={e => update(i, 'name', e.target.value)} placeholder={t('fields.keyName')} aria-label={t('fields.keyName')}
              style={{ flex: 1, padding: '5px 7px', fontSize: 12, border: '1px solid var(--border)', borderRadius: 6, outline: 'none' }} />
            <input value={p.value} onChange={e => update(i, 'value', e.target.value)} placeholder={t('fields.keyValue')} aria-label={t('fields.keyValue')}
              style={{ flex: 1, padding: '5px 7px', fontSize: 12, border: '1px solid var(--border)', borderRadius: 6, outline: 'none' }} />
            <RowRemoveButton onClick={() => remove(i)} label={t('common:remove')} />
          </div>
        ))}
        {/* HUISSTIJL-1: the ONE "+ add" affordance, app-wide (§3A). */}
        <DrawerAddButton onClick={add} label={t('fields.add')} />
      </div>
    )
  }
  // Plain single-line text gets the variable picker too (numbers/dates never do).
  if ((field.type === 'text' || field.type == null) && variables?.length) {
    return <TextFieldWithVars field={field} value={value} onChange={onChange} variables={variables} insertMode={field.insertMode} />
  }
  // NUMBER-BLANK-1: a cleared number field stores '' (blank), never Number('') = 0. The engine reads
  // blank as "unset" (BaseModule::limit: blank → null = no cap) but clamps 0 to 1, so a cleared
  // "Max. items" used to sync exactly one record. Dates and text pass through as typed.
  const coerce = (raw: string) => field.type === 'number' ? (raw === '' ? '' : Number(raw)) : raw
  return (
    <input type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
      value={(value ?? field.default ?? '') as string}
      placeholder={fieldPlaceholder(t, i18n, field.placeholder)} aria-label={fieldLabel(t, i18n, field.label)}
      onChange={e => onChange(field.key, coerce(e.target.value))}
      style={PANEL_INPUT_STYLE}
      onFocus={e => (e.target.style.borderColor = 'var(--color-primary)')}
      onBlur={e  => (e.target.style.borderColor = 'var(--border)')} />
  )
}
