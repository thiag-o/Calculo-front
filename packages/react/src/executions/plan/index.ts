// Sub-vertical "plan" of "executions" (E13-46): the plan of the origins that "Executar lote" and "Simular" show before the
// trigger. Used by the dialogs of `trigger/` and `simulation/`; `executions/index.ts` exports it for the "Simular" by
// reference file of the "test-cases" vertical.
export { ExecutionPlanSection } from './ExecutionPlanSection';
export type { ExecutionPlanSectionProps } from './ExecutionPlanSection';
export { PLAN_DELAY_MS, executionPlanKey, useExecutionPlan, useFormExecutionPlan } from './queries';
export type { ExecutionPlanOptions, ExecutionPlanRequest, ExecutionPlanState } from './queries';
export { PLAN_FAILURE, blockedReason, whenText } from './messages';
export type { ExecutionPlanItem } from './messages';
