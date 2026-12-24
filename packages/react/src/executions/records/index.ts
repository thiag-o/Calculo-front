// Sub-vertical "records" of "executions" (E6-21): the records table of one execution, with its filter, and the side
// drawer with the stored trace of a record. Used by the panel (`detail/`); the trace itself comes by render prop
// (`renderRecordTrace`), because executions never imports the editor (ADR 0062).
export { ExecutionRecords, NO_RECORDS_FILTER, apiRecordFilter } from './ExecutionRecords';
export type { ErrorGroupFilter, ExecutionRecordsProps, RecordsFilter } from './ExecutionRecords';
export { MINIMAL_TRACE_NOTE, RecordTraceDrawer } from './RecordTraceDrawer';
export type { RecordActionRenderProps, RecordTraceDrawerProps, RecordTraceRenderProps, RenderRecordAction, RenderRecordTrace } from './RecordTraceDrawer';
export { BATCH_KEY_NAME, BATCH_SOURCE_NAME, RECORD_STATUS, errorGroupLabel, errorPathLabel, nodelessName, recordKeyText, STOPPED_BEFORE_CALCULATION } from './labels';
// What the "Depurar" screen (E11-22, `debug/`) shares with the drawer: the label, the types of the values (the frozen ones and
// the one of each state), the names of the blocks and the message of an error of the trace.
export { DEBUG_LABEL, traceErrorMessage } from './messages';
export { frozenTypeSymbols } from './frozenTypes';
export { stateNodes, stateSymbols } from './StateTrace';
export { ITEMS_ONLY_IN_FULL_NOTE, blockNames } from './MultipleItems';
