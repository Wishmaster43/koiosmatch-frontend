/**
 * useWorkflowFolderActions - the folder layer of the workflows page: sidebar selection and drag-target state, folder
 * create/delete (detaching the workflows a deleted folder held) and the optimistic move of a workflow into a folder. Moved
 * verbatim out of useWorkflowsData (SIZE-TRIGGER-1: the WORKFLOW-DISPLAY-NAME-HELPER-FE-1 adoption pushed that hook past
 * 400 lines); the list state and the one confirm dialog stay in the parent, which hands in what these actions need, and the
 * result is spread back into useWorkflowsData's return, so every consumer and the three existing suites see the same shape.
 */
import { useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { useTranslation } from 'react-i18next'
import api, { unwrap } from '@/lib/api'
import { notifyError } from '@/lib/notify'
import { notifyApiError } from '@/lib/extractApiError'
import { useAuth } from '@/context/AuthContext'
import { useSeedLabel } from '@/lib/useSeedLabel'
import type { useConfirm } from '@/hooks/useConfirm'
import type { Workflow } from '@/types/workflow'

// A workflow folder (left sidebar grouping).
// FOLDER-SLOT-1 was reversed (31-08): the server no longer lists app-gated folders at
// all, so `locked`/`unlocked_by_app` are LEGACY optional fields kept only so an older
// response still filters safely (measured 03-09: GET /workflow-folders omits them).
export interface WorkflowFolder { id: string | number; name: string; locked?: boolean; unlocked_by_app?: string | null; [k: string]: unknown }
export type FolderId = string | number | null

// What the folder actions need from the list hook that owns the workflows, the folders and the confirm dialog.
interface FolderActionDeps {
  workflows: Workflow[]
  setWorkflows: Dispatch<SetStateAction<Workflow[]>>
  setFolders: Dispatch<SetStateAction<WorkflowFolder[]>>
  canManageFolders: boolean
  confirm: ReturnType<typeof useConfirm>['confirm']
}

// Folder selection/drag state + the three folder mutations, verbatim from useWorkflowsData.
export function useWorkflowFolderActions({ workflows, setWorkflows, setFolders, canManageFolders, confirm }: FolderActionDeps) {
  const { t } = useTranslation(['workflows', 'common'])
  const auth = useAuth()
  // LOOKUP-I18N-1: a seeded folder name renders in the user language in the confirm dialog too, so the name they see there
  // matches the row they clicked.
  const seedLabel = useSeedLabel()
  // Folder navigation (sidebar selection + drag target) lives alongside the folder
  // CRUD below, since deleteFolder needs to clear the selection when it's the deleted one.
  const [selectedFolder, setSelectedFolder] = useState<FolderId>(null)   // null = all, 'unassigned' = no folder, uuid = a folder
  const [dragOverFolder, setDragOverFolder] = useState<FolderId>(null)
  const dragWf = useRef<string | number | null>(null)

  // User created a new workflow folder: posts it and appends the server's own row.
  const createFolder = async (name: string) => {
    try {
      const res = await api.post('/workflow-folders', { name })
      setFolders(prev => [...prev, unwrap<WorkflowFolder>(res)])
    } catch {
      // A failed create used to fail silently — give the same feedback as every other mutation here.
      notifyError(t('common:actionFailed'))
    }
  }

  // User asked to delete a folder: confirms first, then detaches any workflows it held
  // rather than deleting them. Measured 03-09 (COHERENCE-INVENTORY, PROBE P4): the
  // backend always answers 200 and detaches (folder_id = null); the old 409 branch
  // described a rule that never existed and is gone.
  const deleteFolder = (folder: WorkflowFolder) => {
    if (!canManageFolders) return
    confirm(t('page.deleteFolderConfirm', { name: seedLabel('workflowFolders', { label: folder.name }) }), async () => {
      try {
        await api.delete(`/workflow-folders/${folder.id}`)
        setFolders(prev => prev.filter(f => f.id !== folder.id))
        setWorkflows(prev => prev.map(w => w.folder_id === folder.id ? { ...w, folder_id: null } : w))
        if (selectedFolder === folder.id) setSelectedFolder(null)
      } catch (e) {
        notifyApiError(e, t, t('common:actionFailed'))
      }
    }, { danger: true })
  }

  // User moved a workflow into a (different) folder: updates optimistically, rolling
  // back and toasting on failure (mirrors handleToggleStatus's own pattern).
  const moveToFolder = async (workflowId: string | number | null, folderId: FolderId) => {
    setWorkflows(prev => prev.map(w => w.id === workflowId ? { ...w, folder_id: folderId } : w))
    const wf = workflows.find(w => w.id === workflowId)
    if (!wf) return
    // AIK-02: the folder is the only field that changes — a partial PUT (see handleToggleStatus).
    api.put(`/workflows/${workflowId}`, { folder_id: folderId }).catch((err: unknown) => {
      // Roll back the optimistic move and say so — mirrors handleToggleStatus's rollback+toast.
      setWorkflows(prev => prev.map(w => w.id === workflowId ? { ...w, folder_id: wf.folder_id } : w))
      notifyApiError(err, t, t('common:actionFailed'), { canFix: auth?.isSuperAdmin?.() === true })
    })
  }
  return { selectedFolder, setSelectedFolder, dragOverFolder, setDragOverFolder, dragWf, createFolder, deleteFolder, moveToFolder }
}
