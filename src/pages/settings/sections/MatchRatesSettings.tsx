/**
 * MatchRatesSettings — Settings → Matches → the purchase→sale conversion factor.
 * Danny 22-07: this is a MATCH concept (the rate-proposal fallback: purchase rate ×
 * this factor when no price agreement fits a match's function/CAO/schaal/trede),
 * so it lives here as its own block, not under Vacancies → Matching where it used to
 * render (VacancyMatchingSettings). Only the SCREEN moved — it still persists to the
 * same tenant-wide /settings/matching resource the vacancy strictness slider uses.
 *
 * S-1: conversion_factor is now stripped for callers without billing.view permission.
 * When absent, the field is hidden and the conversion_factor key is never PUT.
 */
import { useState, useEffect } from 'react'
import type { ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle } from 'lucide-react'
import api from '@/lib/api'
import { notifyError } from '@/lib/notify'
import { PageTitle, PageSubtitle } from '@/components/ui/typography'
import { useMatchingSettingsRow, invalidateMatchingSettings } from '@/pages/settings/lib/matchingSettingsQuery'

// See the file's top doc above; the purchase-to-sale conversion factor, persisted to the shared tenant matching settings resource.
export default function MatchRatesSettings() {
  const { t } = useTranslation('settings')
  // Nullable: '' = no factor configured (falls back to purchase-only, source: none).
  const [conversionFactor, setConversionFactor] = useState('')
  const [savedFactor, setSavedFactor] = useState('') // last server-confirmed value, for revert-on-failure
  // LIVE-DATA-1: the shared matching row; an error is never the same as "no factor configured".
  const { data, isPending: loading, isError: loadError } = useMatchingSettingsRow()
  // S-1: conversion_factor is hidden when absent from the response (no billing.view).
  const hasConversionFactorField = !!data && 'conversion_factor' in data

  // Sync the input and the last confirmed value from the server row.
  useEffect(() => {
    if (!data) return
    const raw = data.conversion_factor
    const cf = raw != null ? String(raw) : ''
    setConversionFactor(cf); setSavedFactor(cf)
  }, [data])

  // Saves on blur (partial PUT) — optimistic, revert + toast on failure. An empty
  // input persists null (no factor configured); a non-numeric or non-positive value
  // is rejected locally and reverted, no request sent.
  // S-1: when conversion_factor is absent from the response, never PUT the key.
  const saveConversionFactor = async () => {
    if (!hasConversionFactorField) return // Hidden when not present; do not PUT.
    const trimmed = conversionFactor.trim()
    if (trimmed === savedFactor) return
    const num: number | null = trimmed === '' ? null : Number(trimmed)
    if (num !== null && (!isFinite(num) || num <= 0)) { setConversionFactor(savedFactor); return }
    try { await api.put('/settings/matching', { conversion_factor: num }); setSavedFactor(trimmed); invalidateMatchingSettings() }
    catch { setConversionFactor(savedFactor); notifyError(t('matchRates.saveFailed')) }
  }

  return (
    <div style={{ maxWidth: 560 }}>
      <PageTitle>{t('matchRates.title')}</PageTitle>
      <PageSubtitle as="p" style={{ marginTop: 2 }}>{t('matchRates.subtitle')}</PageSubtitle>
      {loading ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 14 }}>{t('common.loadingShort')}</p>
      ) : loadError ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, color: 'var(--color-danger-text)', fontSize: 13 }}>
          <AlertTriangle size={14} /> {t('matchRates.loadError')}
        </div>
      ) : hasConversionFactorField ? (
        // S-1: only render the input when conversion_factor is present in the response.
        <input type="number" step="0.01" min="0" value={conversionFactor}
          onChange={(e: ChangeEvent<HTMLInputElement>) => setConversionFactor(e.target.value)}
          onBlur={saveConversionFactor}
          placeholder={t('matchRates.placeholder')}
          aria-label={t('matchRates.title')}
          style={{ marginTop: 14, width: 140, height: 34, padding: '0 10px', fontSize: 13,
            fontFamily: 'JetBrains Mono, monospace', border: '1px solid var(--border)', borderRadius: 8,
            outline: 'none', boxSizing: 'border-box', background: 'var(--surface)', color: 'var(--text)' }} />
      ) : null}
    </div>
  )
}
