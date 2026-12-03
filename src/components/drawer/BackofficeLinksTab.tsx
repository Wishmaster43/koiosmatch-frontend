/**
 * BackofficeLinksTab ("Koppelingen") — the HelloFlex + Shiftmanager cards shared by
 * every entity that carries `backoffice_links[]` (candidates, customers, locations,
 * departments, contacts, matches — EXTRACT-1, KOPPELINGEN-META-1). Both systems link
 * through the same generic POST /sync/{entity}/{id} { system } endpoint, which also
 * stamps who/when the link was FIRST made. Extracted verbatim from the candidate
 * IntegrationsTab (§3A/§11: one shared component, adopted everywhere, never copied) —
 * the candidate tab keeps its own PDOK card and renders this component around it via
 * `children`. No fake affordances (§3): every button here fires a real request; the
 * "Koppelen"/"Opnieuw koppelen" buttons render disabled when the caller's own
 * permission check (`canLink`) is false — the backend still re-checks regardless.
 * Card bodies live in backofficeLinkCards.tsx (§3 size discipline); this file only
 * wires the app gate + the two mutations (link / sync-now).
 */
import { useState, useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { useApps } from '@/context/AppsContext'
import { useAuth } from '@/context/AuthContext'
import api, { unwrap } from '@/lib/api'
import { notify, notifySuccess, notifyError } from '@/lib/notify'
import { notifyApiError, APPS_SETTINGS_HASH } from '@/lib/extractApiError'
import { useTranslation } from 'react-i18next'
import { HelloflexCard, ShiftmanagerCard } from './backofficeLinkCards'
import { backofficeLinkOf } from '@/lib/backofficeLink'
import { withIdempotencyKey } from '@/lib/idempotency'
import { useConfirm } from '@/hooks/useConfirm'
import { useHelloflexClaimRelease } from './useHelloflexClaimRelease'
import type { ApiBackofficeLink, BackofficeLink } from '@/lib/backofficeLink'
import type { Id } from '@/types/common'
import type { operations } from '@/types/api-generated'

export { CardTitle } from './backofficeLinkCards'

type BackofficeSystem = 'helloflex' | 'shiftmanager'
// Request body typed from the OpenAPI spec (§10 type-gen adoption) — the ONE
// generic sync endpoint both systems share (paths['/api/sync/{entity}/{id}']).
type SyncBody = operations['postSyncEntityId']['requestBody']['content']['application/json']

interface BackofficeLinksTabProps {
  // URL plural token the generic sync endpoint expects: candidates/customers/
  // locations/departments/contacts/matches (§0.10 endpoint naming).
  entity: string
  id: Id
  helloflexLink: BackofficeLink | null
  shiftmanagerLink: BackofficeLink | null
  // The caller's own permission check (customers.update / matches.update / …,
  // per entity — see BackofficeEntityRegistry). The "Koppelen" buttons render
  // disabled, never gone, when false; the backend re-checks regardless (§7).
  canLink: boolean
  // Nested entities (locations under customers, departments under customers) use
  // a different refetch URL than the default `/{entity}/{id}` — e.g.
  // `/customers/{customerId}/locations/{id}`. Pass it here to fix the 404.
  refetchUrl?: string
  // HF-CLAIM-RELEASE-1: the entity's release route for an open HelloFlex claim, computed by the
  // caller (candidates and customer contacts carry one; customers, locations, departments and
  // matches have no route and pass nothing, so no button renders there, §3 no fake affordance).
  claimReleaseUrl?: string
  // Entity-specific extra cards rendered ABOVE HelloFlex/Shiftmanager (mirrors the
  // candidate's PDOK card, which stays candidate-only and is passed in here).
  children?: ReactNode
}

// Renders the linking tab: gates the HelloFlex/Shiftmanager cards on which connector apps are enabled, and owns the link/sync mutations below.
export default function BackofficeLinksTab({ entity, id, helloflexLink, shiftmanagerLink, canLink, refetchUrl, claimReleaseUrl, children }: BackofficeLinksTabProps) {
  // MODULE-403-DEEPLINK-1: only a super admin can open the connectors screen the toast links to.
  const auth = useAuth()
  const canFix = auth?.isSuperAdmin?.() === true
  const { t } = useTranslation('common')
  // GATING-MATRIX (Danny 23-07): the link cards gate on the CONNECTOR APP ONLY —
  // the sm/hf MODULE is the read/reports side and must NOT reveal the linking
  // surface (Yesway: hf module on, hf app off → no HelloFlex card).
  const apps = useApps()
  const isAppEnabled = apps?.isAppEnabled ?? (() => false)
  const showHelloflex = isAppEnabled('hf')
  const showShiftmanager = isAppEnabled('shiftmanager')

  // KOPPELINGEN-REFRESH-1 (Danny 14-08: a hard refresh was needed — the tab used
  // to refresh itself but no longer did): self-contained refetch, so this tab always
  // updates after its own mutations regardless of whether the parent drawer wires an
  // onUpdate callback — the caller changed six times across entities and drifted.
  // Mirrors the alive-guard pattern from the candidate PDOK poll (IntegrationsTab):
  // a mount ref re-armed in the effect SETUP (StrictMode double-mount safe), so a
  // stray response after unmount never sets state.
  const [linksOverride, setLinksOverride] = useState<{ helloflex: BackofficeLink | null; shiftmanager: BackofficeLink | null } | null>(null)
  const mountedRef = useRef(true)
  // Re-arm the mounted flag on every mount (StrictMode double-mount) so a stray response after unmount can't set state.
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])
  // A drawer switching to a different record (new `id`) must drop the stale
  // override — otherwise the previous record's refetched links would leak in.
  useEffect(() => { setLinksOverride(null) }, [entity, id])
  // Re-fetch the record from its own entity route and rebuild the link overrides; only overwrites state when the response genuinely carries backoffice_links.
  const refetchLinks = async () => {
    try {
      const url = refetchUrl ?? `/${entity}/${id}`
      const res = await api.get(url)
      if (!mountedRef.current || !res) return
      const fresh = unwrap<{ backoffice_links?: ApiBackofficeLink[] | null }>(res)
      // Only a response that actually carries the relation counts as a real
      // refetch — a response shaped for something else (or a stub without the
      // field) must never wipe the just-fired optimistic "pending" overlay.
      if (!fresh || typeof fresh !== 'object' || !Array.isArray(fresh.backoffice_links)) return
      setLinksOverride({
        helloflex: backofficeLinkOf(fresh?.backoffice_links, 'helloflex'),
        shiftmanager: backofficeLinkOf(fresh?.backoffice_links, 'shiftmanager'),
      })
      // The refetched record is now the source of truth — drop the optimistic
      // "pending" overlay so a fast worker's real status (linked/failed) shows.
      setQueuedStatus({})
    } catch {
      // Silent — the optimistic status overlay already reflects the just-fired
      // action; a failed refetch just keeps showing the last-known link state.
    }
  }
  // Effective links: a completed refetch wins, else whatever the caller passed in.
  const effectiveHelloflexLink = linksOverride ? linksOverride.helloflex : helloflexLink
  const effectiveShiftmanagerLink = linksOverride ? linksOverride.shiftmanager : shiftmanagerLink

  // Start-linking: the ONE generic POST both systems share, entity-agnostic via
  // the `entity` URL token. Optimistic: a spinner while in flight, then the 202's
  // `pending` snapshot overlays the card locally until the record is refetched
  // with the real linked/failed result. Never fires on its own (§13), and never
  // fires at all once `canLink` is false.
  const [linking, setLinking] = useState<Partial<Record<BackofficeSystem, boolean>>>({})
  const [queuedStatus, setQueuedStatus] = useState<Partial<Record<BackofficeSystem, string>>>({})
  // Fire the shared sync POST for one system, optimistically show pending, then refetch so the card reflects the real linked/failed result.
  const onLink = async (system: BackofficeSystem) => {
    if (linking[system] || !canLink) return
    setLinking(s => ({ ...s, [system]: true }))
    try {
      const body: SyncBody = { system }
      const { data } = await api.post(`/sync/${entity}/${id}`, body)
      if (data?.skipped) {
        // HF-ENTITY-SYNC-1a (D-H3b): a HelloFlex person is created by the ensure step of a workflow;
        // the sync queued nothing, so no pending overlay, only the honest notice (link = real row or null).
        notify('info', t('backofficeLinks.common.skippedEnsurerOwned'))
      } else {
        setQueuedStatus(s => ({ ...s, [system]: data?.link?.status ?? 'pending' }))
        // CLAIM-1: a double click inside an already-live sync claim (<15 min) answers
        // `already_queued: true` on the same 202: show "koppeling loopt al" instead
        // of the fresh "link started" toast, since nothing new was actually queued.
        if (data?.already_queued) notify('info', t('backofficeLinks.common.alreadyQueued'))
        else notifySuccess(t('backofficeLinks.common.linkStarted'))
      }
      // KOPPELINGEN-REFRESH-1: pull the real record right after the sync call
      // resolves, so the card shows the actual linked/failed result without a
      // hard reload — the async worker often lands the result within this window.
      await refetchLinks()
    } catch (err) {
      // HF-CONTRACTMAP-1: an unmapped contract form is an honest, actionable notice
      // (points at Settings → HelloFlex), never the raw 409 server message.
      notifyApiError(err, t, t('backofficeLinks.common.linkFailed'), { settingsHash: APPS_SETTINGS_HASH, canFix })
    } finally {
      setLinking(s => ({ ...s, [system]: false }))
    }
  }

  // Manual "Nu synchroniseren" (Shiftmanager only, once linked) — its own lightweight
  // one-off endpoint, entity-prefixed per the sm_ naming convention (§0.10):
  // POST /sm_{entity}/sync/{externalId}. Only ONE of those routes exists today
  // (grepped from the generated OpenAPI spec, 28-07). Rendering the button for the
  // other entities would ship a control that fails 404 on every single click — an
  // error toast does not make a dead button honest (§3 "no fake affordances"), so it
  // simply is not offered until the route lands. Add the entity here the day it does.
  const SM_SYNC_ROUTES = ['candidates']
  const canSyncNow = SM_SYNC_ROUTES.includes(entity)
  const smExternalId = effectiveShiftmanagerLink?.status === 'linked' ? effectiveShiftmanagerLink.externalId ?? null : null
  const [syncing, setSyncing] = useState(false)
  // Manual Shiftmanager resync for an already-linked record; only offered on entities the sm_ sync route actually supports.
  const onSyncNow = async () => {
    if (!smExternalId || syncing || !canSyncNow) return
    setSyncing(true)
    try {
      // IDEMP-KEY-BODYLESS-1: a bare resync POST carries its own per-click key so a double click never resyncs twice.
      await api.post(`/sm_${entity}/sync/${smExternalId}`, undefined, withIdempotencyKey())
      notifySuccess(t('backofficeLinks.shiftmanager.syncSuccess'))
      // KOPPELINGEN-REFRESH-1: same self-refetch after a manual resync.
      await refetchLinks()
    } catch (err) {
      // CONTRACT-SMALL-1: the stable sm_* codes get a translated sentence, never the server prose.
      const code = (err as { response?: { data?: { code?: string } } })?.response?.data?.code
      const codeKey = code === 'sm_not_found' ? 'backofficeLinks.shiftmanager.syncNotFound'
        : code === 'sm_unexpected_response' ? 'backofficeLinks.shiftmanager.syncUnexpected' : null
      if (codeKey) notifyError(t(codeKey))
      else notifyApiError(err, t, t('backofficeLinks.shiftmanager.syncFailed'), { settingsHash: APPS_SETTINGS_HASH, canFix })
    } finally {
      setSyncing(false)
    }
  }

  // HF-CLAIM-RELEASE-1: dropping an open HelloFlex claim is irreversible for the claim (the next
  // ensure may create again), so it runs behind the house confirm dialog, never window.confirm.
  const { confirm, dialog } = useConfirm()
  const claimRelease = useHelloflexClaimRelease(claimReleaseUrl, t, refetchLinks)
  // Opens the confirmation; the hook fires the POST only after the user clicked through.
  const onReleaseClaim = () => confirm(t('backofficeLinks.helloflex.releaseClaimMessage'), () => { void claimRelease.release() },
    { title: t('backofficeLinks.helloflex.releaseClaimTitle'), confirmLabel: t('backofficeLinks.helloflex.releaseClaimConfirm'), danger: true })

  // Effective status per system: the just-clicked optimistic overlay wins, else
  // the mapped link's real status, else "never attempted" (null).
  const hfStatus = queuedStatus.helloflex ?? effectiveHelloflexLink?.status ?? null
  const smStatus = queuedStatus.shiftmanager ?? effectiveShiftmanagerLink?.status ?? null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {children}
      {showHelloflex && (
        <HelloflexCard status={hfStatus} link={effectiveHelloflexLink} canLink={canLink}
          busy={!!linking.helloflex} onLink={() => onLink('helloflex')}
          onReleaseClaim={claimReleaseUrl ? onReleaseClaim : undefined} releasing={claimRelease.releasing} />
      )}
      {showShiftmanager && (
        <ShiftmanagerCard status={smStatus} link={effectiveShiftmanagerLink} canLink={canLink}
          busy={!!linking.shiftmanager} syncing={syncing} canSyncNow={canSyncNow}
          onLink={() => onLink('shiftmanager')} onSyncNow={onSyncNow} />
      )}
      {dialog}
    </div>
  )
}
