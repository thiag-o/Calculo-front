// Sub-vertical "failure-retry" of "executions" (E11-15, E11-20): the **Reprocessar falhas** dialog, which reads again only
// the records with error of a finished execution and takes, for each Excel file read, an optional corrected `.xlsx`
// (`multipart/form-data`, field `files[<dataset_id>]`). Used by the panel (`detail/`).
export { FailureRetryDialog } from './FailureRetryDialog';
export type { FailureRetryDialogProps } from './FailureRetryDialog';
export { FAILURE_RETRY_PERMISSION, canRetryFailures, shortHash } from './messages';
export { useRetryFailures } from './queries';
