// Sub-vertical "dismissals" of "executions" (E11-15, E11-21): the modal **Ignorar com justificativa** (the justification with
// the counter, by error group or by the chosen records) and the section **Ignorados** of the panel. Used by the panel
// (`detail/`) and the records (`records/`).
export { DismissDialog } from './DismissDialog';
export type { DismissDialogProps } from './DismissDialog';
export { DismissedSection } from './DismissedSection';
export type { DismissedSectionProps } from './DismissedSection';
export {
  DISMISS_KEYS_LIMIT,
  DISMISS_PERMISSION,
  canDismiss,
  currentTarget,
  selectionDismissReason,
} from './messages';
export type { DismissTarget } from './messages';
export { dismissalsKey, useDismissRecords, useDismissals } from './queries';
export type { Dismissal, DismissalRequest, DismissalResult } from './queries';
