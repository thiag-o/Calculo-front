// Sub-sub-vertical "origin" of the dependencies (E13-40): the choice between a dataset and the result of a workflow, used by
// the Fonte blocks and by the batch source, and the columns of either one.
export { OriginField } from './OriginField';
export type { OriginFieldProps, SourceOrigin } from './OriginField';
export { useSourceColumns } from './useSourceColumns';
export type { SourceColumn, SourceColumns, SourceOriginValue } from './useSourceColumns';
export { COLUMN_GROUPS, noVersionText, REMOVED_COLUMN } from './messages';
