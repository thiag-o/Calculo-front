// Sub-vertical "debug" of "executions" (E11-22): the "Depurar" screen of one stored record, with the canvas by render prop
// (`renderRecordCanvas`; the module passes the `RecordCanvas` of the editor, ADR 0062), the panel of the block, the navigation
// in the error group and **Salvar como teste** by render prop (ADR 0078). Also the "Depurar o primeiro" of an error group.
export { RecordDebug } from './RecordDebug';
export type { RecordCanvasRenderProps, RecordDebugProps, RenderRecordCanvas } from './RecordDebug';
export { debugAnalysisKey, useFirstRecordOfGroup } from './queries';
export type { DebugGroup } from './queries';
export { NO_RECORD_TO_DEBUG, firstRecordErrorMessage } from './messages';
