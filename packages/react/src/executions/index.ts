// Vertical "executions" (ADR 0003).
// Executions: list, panel, tree of composite executions and debug with trace.
// This file is the vertical's public interface; the rest of the folder is private.

// The form of the parameters of a run (E6-16): the editor's preview and "Calcular" use it too. With the search over the
// values of a query (E7-23) and the schedule mode, Fixo | Relativo (E7-24).
export {
  ParameterForm,
  RELATIVE_LABELS,
  initialFieldState,
  parameterErrorsFrom,
  readParameters,
  readScheduleParameters,
  relativesFor,
  scheduleFormValues,
  useParameterForm,
  useScheduleParameterForm,
} from './parameter-form';
export type {
  ParameterErrors,
  ParameterFieldState,
  ParameterFormController,
  ParameterFormMode,
  ParameterFormOptions,
  ParameterFormProps,
  ParameterFormStateProps,
  ParameterFormValues,
  ParameterValue,
  ParametersReading,
  ScheduleParameter,
  ScheduleParameterFormController,
  ScheduleParametersReading,
  WorkflowParameter,
} from './parameter-form';

// The execution list (E6-20): the tenant one (`/executions`) and the one of a workflow (`workflowId`), the same component.
export { ExecutionList, NO_EXECUTION_LIST_CHOICES } from './list';
export type { ExecutionListChoices, ExecutionListProps } from './list';

// "Executar lote" and its dialog (E6-19), for the editor header and the workflow Overview (F104).
export { TriggerExecution, TriggerExecutionDialog, TRIGGER_PERMISSION as EXECUTIONS_TRIGGER_PERMISSION } from './trigger';
export type { TriggerExecutionProps, TriggerExecutionDialogProps } from './trigger';

// The panel of one execution (E6-21), for `/executions/:id` (F104). The trace of a record comes by `renderRecordTrace`: the
// module passes the trace component of the editor, because executions never imports the editor (ADR 0062).
export { ExecutionPanel, TRACES_PERMISSION as EXECUTIONS_TRACES_PERMISSION } from './detail';
export type { ExecutionPanelProps } from './detail';
export type { RecordActionRenderProps, RecordTraceRenderProps, RenderRecordAction, RenderRecordTrace } from './records';

// **Depurar** (E11-22): the screen of one stored record (`/executions/:id/records/:resultKey/debug`, F198). The canvas comes by
// `renderRecordCanvas`: the module passes the `RecordCanvas` of the editor (executions never imports the editor, ADR 0062).
// The panel gets the entries by `onDebugRecord`.
export { RecordDebug, debugAnalysisKey } from './debug';
export type { RecordCanvasRenderProps, RecordDebugProps, RenderRecordCanvas } from './debug';

// **Simular** without a file (E11-16), on the saved draft or on a version: the dialog for the editor bar and the version screen.
export { SimulationDialog, SIMULATION_NOTE } from './simulation';
export type { ComponentSwap, SimulationDialogProps, SimulationTarget } from './simulation';

// The plan of the origins (E13-46), for the "Simular" by reference file of the "test-cases" vertical too.
export { ExecutionPlanSection, blockedReason, useExecutionPlan } from './plan';

// **Reprocessar** (E11-18): the dialog (the published version, every record of the period or the selected ones) that the
// panel, its records and the overlap of "Executar lote" open, and its permission, for whoever shows the entry elsewhere.
export { ReprocessDialog, REPROCESS_PERMISSION as EXECUTIONS_REPROCESS_PERMISSION } from './reprocessing';
export type { ReprocessDialogProps } from './reprocessing';

// **Reprocessar falhas** (E11-20): the dialog (the records with error read again, with an optional corrected Excel file per
// dataset) that the panel opens, and whether it applies to an execution.
export { FailureRetryDialog, FAILURE_RETRY_PERMISSION as EXECUTIONS_FAILURE_RETRY_PERMISSION, canRetryFailures } from './failure-retry';
export type { FailureRetryDialogProps } from './failure-retry';

// **Ignorar com justificativa** (E11-21): the modal (by error group or by the chosen records with error), the section
// **Ignorados** of the panel and the permission, for whoever shows the entry elsewhere.
export { DismissDialog, DismissedSection, DISMISS_PERMISSION as EXECUTIONS_DISMISS_PERMISSION } from './dismissals';
export type { DismissDialogProps, DismissTarget } from './dismissals';

// The diff against the deliveries (E11-17) of a simulation without a file or of a reprocessing, shown in the panel, and its
// cache keys (`['executions', id, 'diff']` and `['executions', id, 'diff', 'records', classes]`).
export { DeliveryDiff, countsSummary, diffKey, diffRecordListsKey, diffRecordsKey } from './diff';
export type { DeliveryDiffProps, DiffClass, DiffCounts, DiffRecord, ExecutionDiff } from './diff';

// The schedules (E7-24), for the Agendamentos tab of the two Execuções screens and the workflow Overview (F131): the list
// (the workflow one with "Novo agendamento"), the dialog, the recurrence in words and the next run of a workflow
// ("Próxima execução: 01/12 às 02:00 · Fechamento mensal").
export {
  NextScheduledRun,
  ScheduleDialog,
  ScheduleList,
  SCHEDULE_PERMISSION as EXECUTIONS_SCHEDULE_PERMISSION,
  SCHEDULES_KEY,
  recurrenceText,
  scheduleListKey,
} from './schedules';
export type { NextScheduledRunProps, Recurrence, Schedule, ScheduleDialogProps, ScheduleListProps } from './schedules';

// The execution routes and their cache keys (`['executions', 'list', filter]`, `['executions', id]` and, under it, the
// records and the trace of each one).
export {
  EXECUTIONS_KEY,
  EXECUTION_LISTS_KEY,
  executionKey,
  executionListKey,
  executionRecordKey,
  executionRecordListsKey,
  executionRecordsKey,
  useExecution,
  useExecutionList,
  statusPresentation,
  useTriggerExecution,
} from './api';
export type {
  Execution,
  ExecutionListFilter,
  ExecutionRecord,
  ExecutionRecordTrace,
  ExecutionStatus,
  NewExecution,
} from './api';
