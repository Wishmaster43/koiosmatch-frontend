/**
 * RolesSettings — list of roles → click a role to open its permission detail
 * (RoleDetail: appearance + branch template + the HelloFlex-style rights list
 * in RolesPermissionMatrix). Thin container: owns the roles/permissions fetch
 * + create/delete, delegates the detail view entirely to RoleDetail.
 */
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Trash2, AlertTriangle, RefreshCw } from 'lucide-react'
import api, { unwrap } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { RoleDetail } from './RoleDetail'
import { roleIconEl, ROLE_ICON_NAMES } from '@/lib/roleIcons'
import { useConfirm } from '@/hooks/useConfirm'
import type { Role, PermissionsByGroup, CreateRoleBody } from './rolesTypes'
import Button from '@/components/ui/Button'
import Spinner from '@/components/ui/Spinner'
import Toggle from '@/components/ui/Toggle'
import { tintBg, tintBorder } from '@/lib/tint'
import { PageTitle, SectionTitle, Caption, PageSubtitle } from '@/components/ui/typography'
import { fieldInputStyle } from '@/components/forms/fieldMetrics'
import { notifyError } from '@/lib/notify'
import { extractApiError } from '@/lib/extractApiError'
import { useAllSettings, useSettingsLoaded, getBoolSetting, saveSettingsKeys, invalidateAllSettingsCache } from '@/lib/settings/useAllSettings'
import { useRoleConsumersSync } from '@/pages/settings/lib/useRoleConsumersSync'
// audit r2-ui-states-3: a failed save must tell the admin, not silently revert (the api client's toast is DEV-only).

// Thin container: owns the roles/permissions fetch and create/delete, and delegates
// the actual permission editing to RoleDetail (see file docblock above).
export default function RolesSettings() {
  const { t } = useTranslation('settings')
  const auth = useAuth()
  // LIVE-DATA-1: shared roles-consumer sync (the ['roles'] keys + the current user) after every role write.
  const syncRoleConsumers = useRoleConsumersSync()
  const isSuperAdmin = auth?.isSuperAdmin?.() ?? false
  const canEdit = isSuperAdmin
  const [roles,       setRoles]       = useState<Role[]>([])
  const [permissions, setPermissions] = useState<PermissionsByGroup>({})
  const [iconOptions, setIconOptions] = useState<string[]>(ROLE_ICON_NAMES)
  const [loading,     setLoading]     = useState(true)
  const [loadError,   setLoadError]   = useState(false)
  const [reloadKey,   setReloadKey]   = useState(0)
  const [newRoleName, setNewRoleName] = useState('')
  const [creating,    setCreating]    = useState(false)
  const [deleting,    setDeleting]    = useState<Role['id'] | null>(null)
  const [editRole,    setEditRole]    = useState<Role | null>(null)
  const { confirm, dialog } = useConfirm()

  // USERS-ROLES-LOC-1 phase 3 — the tenant-wide master switch for per-branch
  // authorization (BranchGrantResolver reads this exact key; seed default OFF,
  // measured in SettingSchema.php — no key means unrestricted, same as today).
  const allSettings = useAllSettings()
  const settingsLoaded = useSettingsLoaded()
  const branchAuthzEnabled = getBoolSetting(allSettings, 'branch_authz_enabled', false)
  // Optimistic override for the switch's own value (Danny 09-09: "of fixen" — the
  // switch must move instantly, not wait for the PUT + settings-cache refetch);
  // null means "trust the server value", set on click, cleared on failure so the
  // toggle springs back to whatever the server actually holds.
  const [branchAuthzOptimistic, setBranchAuthzOptimistic] = useState<boolean | null>(null)
  const toggleBranchAuthz = async (v: boolean) => {
    setBranchAuthzOptimistic(v)
    try {
      await saveSettingsKeys({ branch_authz_enabled: v })
      invalidateAllSettingsCache()
    } catch (err) {
      setBranchAuthzOptimistic(null)
      notifyError(extractApiError(err, t('common:actionFailed')))
    }
  }

  // Loads the role list, the full permission catalogue, and the allowed role-icon set
  // once on mount; the icon fetch degrades to the built-in list on a 404.
  useEffect(() => {
    setLoading(true)
    setLoadError(false)
    Promise.all([api.get<Role[]>('/roles'), api.get<PermissionsByGroup>('/permissions')])
      .then(([rolesRes, permsRes]) => { setRoles(rolesRes.data); setPermissions(permsRes.data) })
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false))
    // Allowed icon set (config/roles.php); fall back to the built-in list on 404.
    api.get('/roles/icons').then(r => {
      const list = unwrap<Array<string | { name?: string; value?: string }>>(r)
      if (Array.isArray(list) && list.length) {
        setIconOptions(list.map(x => (typeof x === 'string' ? x : x.name ?? x.value)).filter((x): x is string => Boolean(x)))
      }
    }).catch(err => notifyError(extractApiError(err, t('common:actionFailed'))))
    // `t` is stable per language; a language switch re-runs the load, which is harmless.
  }, [reloadKey, t])

  // User submitted the "new role" field: creates it and appends the server's own row.
  const createRole = async () => {
    if (!newRoleName.trim()) return
    setCreating(true)
    try {
      const res = await api.post<Role>('/roles', { name: newRoleName.trim() } satisfies CreateRoleBody)
      setRoles(prev => [...prev, res.data]); setNewRoleName('')
      syncRoleConsumers()
    } catch { /* noop */ }
    setCreating(false)
  }

  // User asked to delete a role: confirms first, then removes it and closes the
  // detail panel if that role was the one currently open.
  const deleteRole = (role: Role) => {
    confirm(t('roles.confirmDelete', { name: role.name }), async () => {
      setDeleting(role.id)
      try {
        await api.delete(`/roles/${role.id}`)
        setRoles(prev => prev.filter(r => r.id !== role.id))
        if (editRole?.id === role.id) setEditRole(null)
        syncRoleConsumers()
      } catch { /* noop */ }
      setDeleting(null)
    }, { danger: true })
  }

  // RoleDetail already persisted the change server-side; syncs the local list and
  // the open detail state so both reflect the saved role.
  const handleUpdate = (updated: Role) => {
    setRoles(prev => prev.map(r => r.id === updated.id ? updated : r))
    setEditRole(updated)
  }

  if (loading) return (
    <div className="flex items-center justify-center" style={{ height: 200 }}>
      <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('roles.loading')}</p>
    </div>
  )

  // Load failure gets an honest error + retry instead of a silently empty role list (§9).
  if (loadError) return (
    <div className="flex flex-col items-start" style={{ gap: 10, padding: '24px 0' }}>
      <div className="flex items-center" style={{ gap: 8, color: 'var(--color-danger-text)', fontSize: 13 }}>
        <AlertTriangle size={14} /> {t('roles.loadError')}
      </div>
      <Button variant="secondary" onClick={() => setReloadKey(k => k + 1)}>
        <RefreshCw size={13} /> {t('roles.retry')}
      </Button>
    </div>
  )

  const visibleRoles = roles.filter(r => r.name !== 'super_admin' && r.name !== 'tenant_admin')

  if (editRole) {
    return <RoleDetail role={editRole} permissions={permissions} iconOptions={iconOptions}
      onBack={() => setEditRole(null)} onUpdate={handleUpdate} />
  }

  return (
    <div>
      {/* USERS-ROLES-LOC-1 phase 3 master switch — mirrors BlacklistReasonsSettings'
          toggle card (2a128d67): a small standalone card above the list, disabled
          until the settings blob has loaded so it never flips a stale default. */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-3)', padding: 'var(--space-3) var(--space-4)',
                    border: '1px solid var(--border)', borderRadius: 8, marginBottom: 'var(--space-4)' }}>
        <Toggle checked={branchAuthzOptimistic ?? branchAuthzEnabled} onChange={toggleBranchAuthz} disabled={!settingsLoaded}
          ariaLabel={t('roles.branchAuthz.label')} />
        <div>
          <SectionTitle style={{ marginBottom: 2 }}>{t('roles.branchAuthz.label')}</SectionTitle>
          <Caption>{t('roles.branchAuthz.hint')}</Caption>
        </div>
      </div>

      <div className="flex items-center justify-between mb-5">
        <div>
          <PageTitle>{t('roles.title')}</PageTitle>
          <PageSubtitle as="p" style={{ marginTop: 2 }}>{t('roles.subtitle')}</PageSubtitle>
        </div>
        {/* Create input and button hidden unless user is super-admin. */}
        {canEdit && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {/* Data-entry field identity (native <input> sizing) — not running text, so
                the BodyText atom does not apply here. */}
            <input value={newRoleName} onChange={e => setNewRoleName(e.target.value)}
              placeholder={t('roles.newPlaceholder')} onKeyDown={e => e.key === 'Enter' && createRole()}
              // §4 2b: the field face comes from fieldMetrics' canon; only the width is local.
              style={{ ...fieldInputStyle, width: 150 }} />
            {/* Paired with the name input above — a soft CTA, not the row-level "+ add"
                affordance, so it stays a Button (soft, not solid primary) rather than DrawerAddButton. */}
            <Button variant="primary" onClick={createRole} disabled={creating || !newRoleName.trim()}>
              <Plus size={13} /> {t('roles.create')}
            </Button>
          </div>
        )}
      </div>

      {/* Read-only notice shown when user is not a super-admin. */}
      {!canEdit && (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <Caption>{t('roles.readOnlyNotice')}</Caption>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {visibleRoles.map(role => {
          const permCount = role.permissions?.length ?? 0
          const userCount = role.users_count ?? 0
          const canDelete = userCount === 0
          // eslint-disable-next-line no-restricted-syntax -- DATA: fallback swatch colour for a role without one stored yet, not UI chrome
          const color = role.color || '#6B7280'
          return (
            <div key={role.id}
              style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 18px',
                       background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12 }}>
              {/* Icon swatch — a non-chip tinted surface, so the house tintBg/tintBorder
                  formula applies here rather than SoftChip (§4, HUISSTIJL-1). */}
              <div style={{ width: 36, height: 36, borderRadius: 10, background: tintBg(color), border: tintBorder(color),
                             display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                {roleIconEl(role.icon, { size: 16, color })}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>{role.name}</div>
                <PageSubtitle as="div" style={{ marginTop: 2 }}>
                  {t('roles.rightsCount', { count: permCount })} · {t('roles.usersCount', { count: userCount })}
                </PageSubtitle>
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                {/* PRIMAIR-VLAK-1: this row action wore the accent tint pre-migration — the accent action wears the trio, not neutral secondary (Opus-controle klus d). */}
                <Button variant="primary" onClick={() => setEditRole(role)} disabled={!canEdit}>
                  {t('roles.edit')}
                </Button>
                {/* Delete button hidden unless user is super-admin. */}
                {canEdit && (
                  <Button variant="dangerSoft" iconOnly aria-label={canDelete ? t('roles.deleteTitle') : t('roles.deleteBlocked', { count: userCount })}
                    onClick={() => canDelete && deleteRole(role)} disabled={!canDelete || deleting === role.id}
                    title={canDelete ? t('roles.deleteTitle') : t('roles.deleteBlocked', { count: userCount })}>
                    {deleting === role.id ? <Spinner size={12} /> : <Trash2 size={12} />}
                  </Button>
                )}
              </div>
            </div>
          )
        })}
        {visibleRoles.length === 0 && (
          <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: '20px 0' }}>{t('roles.empty')}</p>
        )}
      </div>
      {dialog}
    </div>
  )
}
