// The states of an execution (E6-8) as people see them: dot + word (estilos.md §7.3).
import type { Schemas } from '../../api';
import type { StatusTone } from '../../design-system';

/** The state of an execution (generated from the contract). */
export type ExecutionStatus = Schemas['ExecutionStatus'];
/** `batch` (delivers the CSV), `simulation` (the batch without delivery, epic 7), `dependency`…, generated from the contract. */
export type ExecutionMode = Schemas['ExecutionMode'];

/** A state never changes again once reached. */
export const FINAL_STATUSES: readonly ExecutionStatus[] = ['completed', 'completed_with_errors', 'aborted', 'cancelled'];

/** Whether the execution may still change (not in a final state). */
export function isRunning(status: ExecutionStatus): boolean {
  return !FINAL_STATUSES.includes(status);
}

export interface StatusPresentation {
  label: string;
  tone: StatusTone;
  /** The dot pulses only while "Na fila" or "Calculando" (estilos.md §5); a wait ("Aguardando …") never pulses. */
  pulsing: boolean;
}

/**
 * The label and the dot of each state (estilos.md §7.3): the phases `loading`, `pre_validating`, `calculating`, `delivering` and
 * `comparing` and `applying_state` are all "Calculando" (E7-21, E9-26); `awaiting_decision` is a wait, without pulse; a finished execution with delivery is "Entregue".
 */
export const STATUS_PRESENTATION: Readonly<Record<ExecutionStatus, StatusPresentation>> = {
  pending: { label: 'Na fila', tone: 'gray', pulsing: true },
  loading: { label: 'Calculando', tone: 'amber', pulsing: true },
  calculating: { label: 'Calculando', tone: 'amber', pulsing: true },
  delivering: { label: 'Calculando', tone: 'amber', pulsing: true },
  pre_validating: { label: 'Calculando', tone: 'amber', pulsing: true },
  comparing: { label: 'Calculando', tone: 'amber', pulsing: true },
  // The Estado (E9-26): the wait for the lock is a wait, amber without pulse; the application is work, "Calculando".
  awaiting_state: { label: 'Aguardando estado', tone: 'amber', pulsing: false },
  applying_state: { label: 'Calculando', tone: 'amber', pulsing: true },
  awaiting_decision: { label: 'Aguardando decisão', tone: 'amber', pulsing: false },
  // Epic 11 (E11-19): the reprocessing waits for the confirmation of the diff; a wait, amber without pulse.
  awaiting_confirmation: { label: 'Aguardando confirmação', tone: 'amber', pulsing: false },
  awaiting_source: { label: 'Aguardando fonte', tone: 'amber', pulsing: false },
  // Epic 13 (E13-15): the wait for the origins is a wait, amber without pulse.
  awaiting_dependencies: { label: 'Aguardando dependências', tone: 'amber', pulsing: false },
  completed: { label: 'Entregue', tone: 'green', pulsing: false },
  completed_with_errors: { label: 'Com erros', tone: 'red', pulsing: false },
  aborted: { label: 'Abortada', tone: 'red', pulsing: false },
  cancelled: { label: 'Cancelada', tone: 'gray', pulsing: false },
};

/** A simulation or a run for another workflow that finished without errors delivers nothing: "Sem entrega" (estilos.md §7.3). */
export const NO_DELIVERY_PRESENTATION: StatusPresentation = { label: 'Sem entrega', tone: 'gray', pulsing: false };

/** The dot and the word of one execution: the state, except when one that never delivers finished without errors (E13-49). */
export function statusPresentation(execution: { status: ExecutionStatus; mode: ExecutionMode }): StatusPresentation {
  if ((execution.mode === 'simulation' || execution.mode === 'dependency') && execution.status === 'completed') return NO_DELIVERY_PRESENTATION;
  return STATUS_PRESENTATION[execution.status];
}

/** The mode filter of the list (E7-21, E13-49): one mode at a time. */
export const MODE_CHOICES: readonly { value: ExecutionMode; label: string }[] = [
  { value: 'batch', label: 'Lotes' },
  { value: 'simulation', label: 'Simulações' },
  { value: 'dependency', label: 'Cálculos para outro workflow' },
];

/** A choice of the status filter: one label of estilos.md §7.3 and the API states it stands for. */
export interface StatusChoice {
  value: string;
  label: string;
  statuses: readonly ExecutionStatus[];
}

/** The status filter, one label at a time (as the audit type filter, D3): "Calculando" covers its six phases. */
export const STATUS_CHOICES: readonly StatusChoice[] = [
  { value: 'pending', label: 'Na fila', statuses: ['pending'] },
  { value: 'awaiting_dependencies', label: 'Aguardando dependências', statuses: ['awaiting_dependencies'] },
  { value: 'running', label: 'Calculando', statuses: ['loading', 'pre_validating', 'calculating', 'applying_state', 'delivering', 'comparing'] },
  { value: 'awaiting_decision', label: 'Aguardando decisão', statuses: ['awaiting_decision'] },
  { value: 'awaiting_source', label: 'Aguardando fonte', statuses: ['awaiting_source'] },
  { value: 'awaiting_state', label: 'Aguardando estado', statuses: ['awaiting_state'] },
  { value: 'completed', label: 'Entregue', statuses: ['completed'] },
  { value: 'completed_with_errors', label: 'Com erros', statuses: ['completed_with_errors'] },
  { value: 'aborted', label: 'Abortada', statuses: ['aborted'] },
  { value: 'cancelled', label: 'Cancelada', statuses: ['cancelled'] },
];
