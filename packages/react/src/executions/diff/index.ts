// Sub-vertical "diff" of "executions" (E11-15, E11-17 and E11-19): the diff of a simulation without a reference file or of
// a reprocessing against what is delivered in the same period (the summary by class and the list with the class filter),
// and the confirmation of the reprocessing (the band with the deadline and **Confirmar entrega**). Used by the panel
// (`detail/`).
export { DeliveryDiff, hasDeliveryDiff } from './DeliveryDiff';
export type { DeliveryDiffProps } from './DeliveryDiff';
export { AwaitingConfirmation } from './ConfirmDelivery';
export type { AwaitingConfirmationProps, ReprocessAgain } from './ConfirmDelivery';
export { EXPIRED_TEXT } from './messages';
export { countsSummary } from './labels';
export { diffKey, diffRecordListsKey, diffRecordsKey, useConfirmDelivery, useDiffRecords, useExecutionDiff } from './queries';
export type { DiffClass, DiffCounts, DiffRecord, ExecutionDiff } from './queries';
