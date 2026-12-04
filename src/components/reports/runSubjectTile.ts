/**
 * runSubjectTile — RUN-COUNT-LABEL-1 (Danny 04-12, history of "Sync diensten": "ik zit bij sync
 * diensten maar zie de uitvoeringen van kandidaten???"): the run tile's count was always labelled
 * "Kandidaten", while `candidates_count` is the engine's generic "rows in the active list at the end
 * of the run" (RunWorkflowStep.php:498, named after candidates by history). The label now follows
 * the START step's module type, and a Shiftmanager shifts sync shows the total its step output
 * carries over all chunks (SM-SYNC-PAGES-1). Shared by WorkflowHistoryView and RunDetailDrawer.
 */
import { Users, CalendarDays, Building2, Briefcase, FileText, Layers } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { RunRow, RunStep } from '@/types/reports'

export type RunSubject = 'candidates' | 'shifts' | 'schedules' | 'customers' | 'vacancies' | 'applications' | 'records'

// Start-module type → the entity the run's count refers to; every other start is a neutral "records".
const SUBJECT_BY_START: Record<string, RunSubject> = {
  candidates: 'candidates', candidate_filter: 'candidates', candidates_fetch: 'candidates',
  sm_candidates: 'candidates', sm_employees: 'candidates', hf_candidates: 'candidates',
  sm_shifts: 'shifts', sm_schedules: 'schedules',
  customers: 'customers', sm_customers: 'customers', hf_customers: 'customers',
  vacancies: 'vacancies', applications: 'applications',
}
// One static locale key per subject (reports namespace), so every key stays greppable.
const KEY_BY_SUBJECT: Record<RunSubject, string> = {
  candidates: 'runs.drawer.candidates', shifts: 'runs.drawer.shifts', schedules: 'runs.drawer.schedules',
  customers: 'runs.drawer.customers', vacancies: 'runs.drawer.vacancies', applications: 'runs.drawer.applications',
  records: 'runs.drawer.records',
}
const ICON_BY_SUBJECT: Record<RunSubject, LucideIcon> = {
  candidates: Users, shifts: CalendarDays, schedules: CalendarDays, customers: Building2,
  vacancies: Briefcase, applications: FileText, records: Layers,
}

// The run's start step: the lowest step_order, else the first one listed.
export function startStepOf(steps: RunStep[]): RunStep | undefined {
  if (!steps.length) return undefined
  return steps.slice().sort((a, b) => (a.step_order ?? 0) - (b.step_order ?? 0))[0]
}

// Which entity the run counted, read from the start step's module type.
export function runSubjectOf(steps: RunStep[]): RunSubject {
  const type = startStepOf(steps)?.module_type ?? ''
  return SUBJECT_BY_START[type] ?? 'records'
}

// The count the tile shows: a shifts sync reports its shift total over all chunks in the start
// step's `sm_sync` output; every other run shows the engine's processed count.
export function runSubjectCount(run: RunRow, steps: RunStep[], subject: RunSubject): number | string {
  const out = startStepOf(steps)?.output as { sm_sync?: { shifts?: unknown } } | undefined
  const shifts = out?.sm_sync?.shifts
  if (subject === 'shifts' && typeof shifts === 'number') return shifts
  return run.candidates_count ?? run.candidates ?? '—'
}

// Label, value and icon for the run tile; `t` is the reports-namespace translator.
export function runSubjectTile(run: RunRow, steps: RunStep[], t: (key: string) => string): { label: string; value: number | string; Icon: LucideIcon } {
  const subject = runSubjectOf(steps)
  return { label: t(KEY_BY_SUBJECT[subject]), value: runSubjectCount(run, steps, subject), Icon: ICON_BY_SUBJECT[subject] }
}
