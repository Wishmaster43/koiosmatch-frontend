import { useState, useEffect, useCallback, lazy, Suspense, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Map as MapIcon, AlertTriangle } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import api, { unwrap } from '@/lib/api'
import { invalidateCachedLookup } from '@/lib/useCachedLookup'
import { isCancel } from 'axios'
import { notifyError, notifySuccess } from '@/lib/notify'
import { fetchAllPages } from '@/lib/fetchAllPages'
import QuickViewToggle from '@/components/ui/QuickViewToggle'
import { useConfirm } from '@/hooks/useConfirm'
import { DEFAULT_LOCATION_COLOR, DEFAULT_LOCATION_ICON } from '@/lib/locationIcons'
import LocationsTable from './locations/LocationsTable'
import { useBranchLinks } from './locations/useBranchLinks'
import type { LinkSystem } from './locations/useBranchLinks'
import { useAuth } from '@/context/AuthContext'
import { useApps } from '@/context/AppsContext'
import { notifyApiError } from '@/lib/extractApiError'
import LocationFormModal from './locations/LocationFormModal'
import ErrorBanner from '@/components/ui/ErrorBanner'
import DrawerAddButton from '@/components/drawer/DrawerAddButton'
import { PageTitle } from '@/components/ui/typography'

// STRAAL-1: Leaflet only loads when the map view opens (§9 — lazy heavy deps).
const LocationsMapView = lazy(() => import('./LocationsMapView'))

// One bureau location as the API returns it (LocationResource) — a superset of
// the editable form fields plus id/in_use, which the form never carries.
export interface LocationRow {
  id: string
  name: string
  in_use?: boolean
  color?: string | null
  icon?: string | null
  [key: string]: unknown
}

// The create/edit form's own draft shape — mirrors EMPTY_FORM's keys.
export type LocationForm = typeof EMPTY_FORM

// Structured address — kept as separate fields so it can be matched/validated and
// composed consistently. Falls back to a legacy `address`/`full_address` string.
const EMPTY_FORM = {
  name: '', street: '', house_number: '', house_number_suffix: '',
  // I18N-1 (BE 5a109b00): optional second address line on the bureau location too.
  address_line_2: '',
  // `province` rides along with the rest of the address (the backend's
  // Store/UpdateLocationRequest validate it) — added 08-08 with the searchable
  // country/province pickers in the form.
  postal_code: '', city: '', province: '', country: '',
  // Business identifiers + contact details, so a location is a full entity.
  coc_number: '', vat_number: '', contact_name: '', phone: '', email: '',
  // VESTIGING-ICOON-1: branding — rides along in the same create/update payload.
  color: DEFAULT_LOCATION_COLOR, icon: DEFAULT_LOCATION_ICON,
  // B-43: is_default flag — the backend keeps exactly one default location.
  is_default: false,
}
// Field keys the API returns/accepts 1:1 (LocationResource ↔ Store/UpdateLocationRequest).
const FORM_KEYS = Object.keys(EMPTY_FORM)

// Prefill the edit form from an existing row — field names already match 1:1.
// Colour/icon fall back to today's default swatch/glyph only when the row truly
// has neither (saved before these columns existed) — never an empty picker state.
function toFormValues(loc: LocationRow): LocationForm {
  const values: Record<string, unknown> = { ...EMPTY_FORM }
  FORM_KEYS.forEach(k => { values[k] = loc[k] ?? '' })
  values.color = loc.color || DEFAULT_LOCATION_COLOR
  values.icon = loc.icon || DEFAULT_LOCATION_ICON
  return values as LocationForm
}

// LOC-DELETE-GUARD-1: the 409 payload's `counts` object uses backend source keys —
// map each to its own i18n label (mirrors the shared lookup in-use pattern §3A).
const USAGE_LABEL_KEYS: Record<string, string> = {
  candidates: 'candidates', candidate_links: 'candidateLinks', customers: 'customers',
  vacancies: 'vacancies', opportunities: 'opportunities', tasks: 'tasks',
  matches: 'matches', appointments: 'appointments',
  // ONIX C-003 census (BE LocationController::usageCounts): the pivots that used to
  // cascade silently now block the delete too — every key the server can send has a label.
  staff_couplings: 'staffCouplings', role_couplings: 'roleCouplings', webhooks: 'webhooks',
  webhook_subscriptions: 'webhookSubscriptions', whatsapp_web_devices: 'whatsappWebDevices', api_keys: 'apiKeys',
  // BE E1 (WAVE2-HIGH-PRIVACY-SCOPE-1, e7a5e827b): call lists on the branch, customer-branch links (customers and
  // customer locations linked to the branch) and customer locations whose branch_id is this branch block the delete too.
  outreach_campaigns: 'outreachCampaigns', branch_links: 'branchLinks', customer_locations: 'customerLocations',
}

// Turn `{ candidates: 3, tasks: 1 }` into "3 candidates, 1 task" (translated,
// ICU-plural) instead of surfacing the raw server payload/message.
function formatUsageCounts(counts: Record<string, number> | undefined, t: (key: string, opts?: Record<string, unknown>) => string): string {
  return Object.entries(counts ?? {})
    .filter(([, count]) => count > 0)
    .map(([key, count]) => t(`locations.usage.${USAGE_LABEL_KEYS[key] ?? key}`, { count }))
    .join(', ')
}

/**
 * LocationsSettings — tenant CRUD for the bureau's own locations (list, map
 * view, create/edit modal, delete guarded by in-use counts). The reference
 * screen for the "+ add" wide-form dialog pattern other create flows mirror.
 */
export default function LocationsSettings() {
  const { t } = useTranslation(['settings', 'common'])
  const auth = useAuth()
  const queryClient = useQueryClient()
  // LIVE-DATA-1: a location write refreshes the ['locations'] option consumers and any cached '/locations' lookup.
  const syncLocationConsumers = () => {
    void queryClient.invalidateQueries({ queryKey: ['locations'] })
    invalidateCachedLookup('/locations')
  }
  const apps = useApps()
  const [locations, setLocations] = useState<LocationRow[]>([])
  const [loading,   setLoading]   = useState(true)
  const [loadError, setLoadError] = useState(false)
  // STRAAL-1: table ↔ map quick-view (office network on the shared radius map).
  const [view,      setView]      = useState('table')
  const [showModal, setShowModal] = useState(false)
  // null = create mode; an id = editing that row (house pencil pattern, §3A).
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form,      setForm]      = useState<LocationForm>(EMPTY_FORM)
  const [saving,    setSaving]    = useState(false)
  const [deletingId,setDeletingId]= useState<string | null>(null)
  const [page,      setPage]      = useState(1)
  const PER_PAGE = 10
  // Re-arm the mounted flag on every mount (StrictMode double-mount) so a stray response after unmount can't set state.
  const mountedRef = useRef(true)
  // a11y (§6): trap focus in the "+ Vestiging" panel + close on Escape while open
  // (Danny 27-07 — the wide-form frame gets the same dialog behaviour as +Match/
  // +Kandidaat). The trap itself is armed INSIDE LocationFormModal (see its
  // docblock) so its effect attaches to a freshly mounted node every time the
  // dialog opens — arming it here would run once at page mount with no node yet
  // useCallback still keeps ONE stable `onClose` identity across re-renders —
  // every keystroke into `form` re-renders this component and, via props,
  // LocationFormModal too; a fresh inline closure here would re-trigger the
  // child's useFocusTrap effect (its deps include `onClose`) on every keystroke,
  // stealing focus back to the first focusable element each time.
  const closeModal = useCallback(() => setShowModal(false), [])
  // House confirm dialog (never native window.confirm, §3A) — staged by remove().
  const { confirm, dialog } = useConfirm()

  // Load all pages of locations — if a tenant has >100 branches, fetch them all
  // via the fetchAllPages helper (pages 1..lastPage concatenated). Abort on unmount.
  useEffect(() => {
    mountedRef.current = true
    const ctrl = new AbortController()
    fetchAllPages<LocationRow>('/locations', {}, ctrl.signal)
      .then(res => { if (mountedRef.current) setLocations(res.rows) })
      // A cancelled request (StrictMode's first mount, a fast unmount) is not a load
      // failure: its rejection lands after the re-mount re-armed mountedRef (§9).
      .catch((err) => { if (mountedRef.current && !isCancel(err)) setLoadError(true) })
      .finally(() => { if (mountedRef.current) setLoading(false) })
    return () => { mountedRef.current = false; ctrl.abort() }
  }, [])

  const openCreate = () => { setEditingId(null); setForm(EMPTY_FORM); setShowModal(true) }
  const openEdit = (loc: LocationRow) => { setEditingId(loc.id); setForm(toFormValues(loc)); setShowModal(true) }

  // One submit for both create (POST) and edit (PATCH — measured contract:
  // `PATCH/PUT /locations/{id}`, permission `settings.update`, see LocationController).
  // LocationResource is a wrapped single resource (`{"data": {...}}`) — unwrap()
  // strips that envelope instead of storing it as-is (the create path silently
  // stored the wrapper before; fixed here so the new edit path renders correctly).
  const submit = async () => {
    if (!form.name.trim()) return
    setSaving(true)
    try {
      if (editingId) {
        const res = await api.patch(`/locations/${editingId}`, form)
        const updated = unwrap<LocationRow>(res)
        setLocations(p => p.map(l => (l.id === editingId ? updated : l)))
      } else {
        const res = await api.post('/locations', form)
        setLocations(p => [unwrap<LocationRow>(res), ...p])
      }
      syncLocationConsumers()
      setShowModal(false); setForm(EMPTY_FORM); setEditingId(null)
    } catch {
      notifyError(t('locations.saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  // The list endpoint already flags a location referenced by other data
  // (LOC-DELETE-GUARD-1) — mirrors the shared lookup `inUse(item)` convention.
  const inUse = (loc: LocationRow) => Boolean(loc.in_use)

  // The actual DELETE /locations/{id} — remove on success or surface the in-use
  // counts on a 409 (never drop the row silently in either case). Only runs after
  // the confirm dialog below approves.
  const doRemove = async (loc: LocationRow) => {
    setDeletingId(loc.id)
    try {
      await api.delete(`/locations/${loc.id}`)
      setLocations(p => p.filter(l => l.id !== loc.id))
      syncLocationConsumers()
      notifySuccess(t('locations.deleteSuccess'))
    } catch (e) {
      const err = e as { response?: { status?: number; data?: { counts?: Record<string, number> } } }
      if (err?.response?.status === 409) {
        // In-use guard: keep the row, flag it, and show WHAT is still linked.
        const list = formatUsageCounts(err.response.data?.counts, t)
        setLocations(p => p.map(l => (l.id === loc.id ? { ...l, in_use: true } : l)))
        notifyError(list ? t('locations.deleteBlocked', { list }) : t('locations.deleteBlockedTooltip'))
      } else {
        notifyError(t('locations.deleteFailed'))
      }
    } finally {
      setDeletingId(null)
    }
  }

  // Stage the house confirm dialog (never native window.confirm) before deleting.
  const remove = (loc: LocationRow) => {
    if (inUse(loc)) return
    confirm(t('locations.confirmDelete', { name: loc.name }), () => doRemove(loc), { danger: true })
  }

  const totalPages = Math.ceil(locations.length / PER_PAGE)
  // Clamp the page against the CURRENT page count as a derived render-time value
  // (no extra effect/state needed — "you might not need an effect"): deleting the
  // last row of page 2 drops totalPages to 1, and without this the raw `page`
  // state kept pointing at the now-gone page 2, showing an empty "no locations
  // yet" table with no way back except a reload. `|| 1` covers the empty-list
  // case (totalPages 0) so the slice below still reads from page 1.
  const safePage = Math.min(page, totalPages) || 1
  const paginated = locations.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE)

  // Optional HelloFlex / Shiftmanager id columns, visible when that connector is on: the app
  // (connector switch) or the module (a legacy package), never gated on the reporting add-on
  // alone (CONNECTOR-VS-REPORTING-1, Danny 19-11).
  // MAPPING-TABLE-BE-1: a branch mapping is READ with settings.view (viewPermissionFor) and
  // WRITTEN with settings.update, so a viewer sees the ids read-only and an admin edits them.
  const canEditLinks = auth?.hasPermission('settings.update') ?? false
  const canLinks = canEditLinks || (auth?.hasPermission('settings.view') ?? false)
  const showHelloflex = canLinks && ((apps?.isAppEnabled('hf') ?? false) || (auth?.hasModule('hf') ?? false))
  const showShiftmanager = canLinks && ((apps?.isAppEnabled('shiftmanager') ?? false) || (auth?.hasModule('sm') ?? false))
  const branchLinks = useBranchLinks(paginated.map(l => l.id), showHelloflex || showShiftmanager)
  // Save one external id; toast the outcome and rethrow so the cell keeps its draft on failure.
  const saveLink = async (id: string, system: LinkSystem, value: string | null) => {
    try {
      await branchLinks.save(id, system, value)
      notifySuccess(t('locations.linkSaved'))
    } catch (err) {
      notifyApiError(err, t, t('locations.linkSaveFailed'), { canFix: auth?.isSuperAdmin?.() === true })
      throw err
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <div>
          <PageTitle>{t('locations.title')}</PageTitle>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{t('locations.subtitle')}</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* Map quick-view via the ONE shared toggle (§4 — never hand-rolled). */}
          <QuickViewToggle size="compact" active={view === 'map'} onToggle={() => setView(v => (v === 'map' ? 'table' : 'map'))}
            label={t('common:map.view')} icon={MapIcon} />
          {/* HUISSTIJL-1: the ONE "+ add" affordance, app-wide (§3A). */}
          <DrawerAddButton onClick={openCreate} label={t('locations.create')} />
        </div>
      </div>

      {loading ? <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('common.loadingShort')}</p> : loadError ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '24px 0', color: 'var(--color-danger-text)', fontSize: 13 }}>
          <AlertTriangle size={14} /> {t('locations.loadError')}
        </div>
      ) : view === 'map' ? (
        // Office-network map (STRAAL-1) — lazy so Leaflet ships only when opened.
        <Suspense fallback={<p style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('common:map.loading')}</p>}>
          <LocationsMapView locations={locations} />
        </Suspense>
      ) : (
        <>
        {/* A failed mapping read is shown once, so empty cells are never read as "unlinked". */}
        {branchLinks.error && <ErrorBanner style={{ marginBottom: 12 }}>{t('locations.linksLoadFailed')}</ErrorBanner>}
        <LocationsTable isLocked={inUse} rows={paginated} page={safePage} totalPages={totalPages} onPageChange={setPage}
          onEdit={openEdit} onDelete={remove} deletingId={deletingId}
          showHelloflex={showHelloflex} showShiftmanager={showShiftmanager} links={branchLinks.get}
          onSaveLink={saveLink} linksLoading={branchLinks.loading} canEditLinks={canEditLinks} />
        </>
      )}

      {showModal && (
        <LocationFormModal editingId={editingId} form={form} setForm={setForm}
          saving={saving} onClose={closeModal} onSubmit={submit} />
      )}
      {/* House confirm dialog (never native window.confirm) — staged by remove(). */}
      {dialog}
    </div>
  )
}
