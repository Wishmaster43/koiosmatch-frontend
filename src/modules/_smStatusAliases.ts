// english-code-ignore: SM_STATUS_LEGACY_VALUES is the alias map of the Shiftmanager candidates step's `status` field
// (SM-STATUS-LOOKUP-1, batch Y): on the LEFT the batch V contract words (all / active / inactive) and the old Dutch
// all-word that older configs still hold, on the RIGHT the Shiftmanager status word each one means ('' = all statuses).
// The BE reads the same aliases (App\Support\Workflow\StepOptionValues) until `workflows:migrate-step-option-values --fix`
// rewrote the stored configs; the builder uses this map for DISPLAY only (fieldControls/LookupSelectField), never to
// rewrite a config behind the user's back. The right-hand words are Shiftmanager's own vocabulary (SmStatus::VOCABULARY).
export const SM_STATUS_LEGACY_VALUES: Record<string, string> = { all: '', alle: '', active: 'actief', inactive: 'nietactief' }
