// How the panel of an execution reads (E6-21; estilos.md §3, §7.3 and §10): the phases, the progress, the resolved
// parameters, the trace level and why the CSV cannot be downloaded. Brazilian pattern for numbers and dates.
import type { Schemas } from '../../api';
import { countText, isRunning, type Execution } from '../api';
import { dateTime } from '../list/format';
import { formatApiNumber, formatDate } from '../../design-system';

export type PhaseState = 'done' | 'current' | 'waiting' | 'waiting_state' | 'deciding' | 'stopped' | 'todo';

export interface Phase {
  key: 'load' | 'pre_validate' | 'calculate' | 'apply_state' | 'deliver' | 'compare';
  label: string;
  state: PhaseState;
}

/** How each phase state is read (it also goes to the screen reader, beside the phase). */
export const PHASE_STATE_WORDS: Readonly<Record<PhaseState, string>> = {
  done: 'concluída',
  current: 'em andamento',
  waiting: 'aguardando a fonte',
  waiting_state: 'aguardando o estado',
  deciding: 'aguardando decisão',
  stopped: 'interrompida',
  todo: 'a fazer',
};

/**
 * Carga → Pré-validação → Cálculo, then Aplicação do estado (only in a workflow with an Estado block, E9-26), then Entrega in
 * the batch or Comparação in the simulation (E7-21). A run for another workflow neither delivers nor compares (E13-49).
 */
function phasesOf(execution: Execution): readonly Omit<Phase, 'state'>[] {
  return [
    { key: 'load', label: 'Carga' },
    { key: 'pre_validate', label: 'Pré-validação' },
    { key: 'calculate', label: 'Cálculo' },
    ...(execution.state_application !== null ? [{ key: 'apply_state', label: 'Aplicação do estado' } as const] : []),
    ...(execution.mode === 'dependency'
      ? []
      : [execution.mode === 'simulation' ? ({ key: 'compare', label: 'Comparação' } as const) : ({ key: 'deliver', label: 'Entrega' } as const)]),
  ];
}

const LOAD = 0;
const PRE_VALIDATE = 1;
const CALCULATE = 2;
const APPLY_STATE = 3;

/** Whether the execution asked for the lock of the states: it got to the application (or to its wait). */
function reachedApplication(execution: Execution): boolean {
  const lock = execution.state_application?.lock;
  return lock !== undefined && (lock.waiting_since !== null || lock.acquired_at !== null);
}

/**
 * Where the execution stopped or waits: the load while the batch was not counted yet (`total_records` null); the
 * pre-validation while it has no result and nothing was calculated, when it blocked the batch (repeated key) or when the
 * alert was cancelled or expired; the application of the state once it asked for the lock; the calculation while records are
 * missing; otherwise the last phase.
 */
function reachedPhase(execution: Execution, last: number): number {
  if (execution.total_records === null) return LOAD;
  if (reachedApplication(execution)) return APPLY_STATE;
  const check = execution.pre_validation;
  if (check === null && execution.progress.records_done === 0) return PRE_VALIDATE;
  if (check?.status === 'blocked') return PRE_VALIDATE;
  if (check?.decision?.choice === 'cancel' || check?.decision?.choice === 'expired') return PRE_VALIDATE;
  return execution.progress.records_done < execution.total_records ? CALCULATE : last;
}

/**
 * The phases, each with its state (E6-8 and E7-21): `awaiting_source` takes the place of `loading`, `pre_validating` or
 * `calculating`; `awaiting_decision` holds the pre-validation.
 */
export function executionPhases(execution: Execution): Phase[] {
  const phases = phasesOf(execution);
  const last = phases.length - 1;
  let at = -1;
  let state: PhaseState = 'current';
  switch (execution.status) {
    case 'pending':
      at = -1;
      break;
    case 'loading':
      at = LOAD;
      break;
    case 'pre_validating':
      at = PRE_VALIDATE;
      break;
    case 'awaiting_decision':
      at = PRE_VALIDATE;
      state = 'deciding';
      break;
    case 'calculating':
      at = CALCULATE;
      break;
    case 'awaiting_state':
      at = APPLY_STATE;
      state = 'waiting_state';
      break;
    case 'applying_state':
      at = APPLY_STATE;
      break;
    case 'delivering':
    case 'comparing':
      at = last;
      break;
    case 'awaiting_source':
      at = Math.min(reachedPhase(execution, last), CALCULATE);
      state = 'waiting';
      break;
    case 'completed':
    case 'completed_with_errors':
      at = phases.length;
      break;
    case 'aborted':
    case 'cancelled':
      at = reachedPhase(execution, last);
      state = 'stopped';
      break;
  }
  return phases.map((phase, index) => ({ ...phase, state: index < at ? 'done' : index === at ? state : 'todo' }));
}

const count = countText;

/**
 * The records done over the total, once the batch was counted: "1.180 de 2.400 registros · 49%". In `applying_state` it is
 * the progress of the application of the state (`state_application.progress`, E9-26), with the chunks it has confirmed.
 */
export interface Progress {
  done: number;
  total: number;
  percent: number;
  text: string;
  /** What the bar counts, for the screen reader. */
  label: string;
}

export function executionProgress(execution: Execution): Progress | null {
  const total = execution.total_records;
  if (total === null) return null;
  const applying = execution.status === 'applying_state' && execution.state_application !== null;
  const { records_done, chunks_done } = applying ? execution.state_application!.progress : execution.progress;
  const done = Math.min(records_done, total);
  const percent = total === 0 ? 100 : Math.floor((done / total) * 100);
  const records = total === 1 ? 'registro' : 'registros';
  const base = `${count(done)} de ${count(total)} ${records} · ${percent}%`;
  if (!applying) return { done, total, percent, text: base, label: 'Registros calculados' };
  const chunks = chunks_done === 0 ? '' : ` · ${chunks_done === 1 ? 'chunk 1 concluído' : `${count(chunks_done)} chunks concluídos`}`;
  return { done, total, percent, text: `Aplicando o estado: ${base}${chunks}`, label: 'Registros aplicados' };
}

/** The trace levels (E6-17). */
export const TRACE_LEVEL_LABELS: Readonly<Record<Schemas['TraceLevel'], string>> = {
  minimal: 'Mínimo',
  standard: 'Padrão',
  full: 'Completo',
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NUMBER = /^-?\d+(?:\.\d+)?$/;

function scalar(value: string | boolean): string {
  if (typeof value === 'boolean') return value ? 'Verdadeiro' : 'Falso';
  if (DATE.test(value)) return formatDate(value);
  if (NUMBER.test(value)) return formatApiNumber(value);
  return value === '' ? '—' : value;
}

/** A resolved parameter, whole: "01/10/2026 a 31/10/2026", "A, B, C, D", "100,00". */
export function parameterText(value: Execution['parameters'][string]): string {
  if (Array.isArray(value)) return value.length > 0 ? value.map(scalar).join(', ') : 'Nenhum valor';
  if (typeof value === 'object' && value !== null) return `${formatDate(value.start)} a ${formatDate(value.end)}`;
  return scalar(value);
}

/** "5%", "2,5%" (the limit comes as API text). */
export function percentText(value: string): string {
  return `${formatApiNumber(value)}%`;
}

/** Whether the delivered file can no longer be downloaded (the deadline passed). */
export function outputExpired(execution: Execution, now: Date): boolean {
  if (execution.status !== 'completed' && execution.status !== 'completed_with_errors') return false;
  if (!execution.output.available) return true;
  const until = execution.output.expires_at ? new Date(execution.output.expires_at).getTime() : Number.NaN;
  return !Number.isNaN(until) && until <= now.getTime();
}

/** Why "Baixar CSV" is disabled in a simulation, always (E7-21, E7-26). */
export const SIMULATION_DOWNLOAD_REASON = 'A simulação não entrega arquivo.';

/**
 * Why "Baixar CSV" is disabled (E6-21: running, aborted, cancelled or expired; E7-21: a simulation never delivers);
 * `undefined` when it can download.
 */
export function downloadReason(execution: Execution, now: Date): string | undefined {
  if (execution.mode === 'simulation') return SIMULATION_DOWNLOAD_REASON;
  if (isRunning(execution.status)) return 'O CSV fica disponível quando a execução terminar';
  if (execution.status === 'aborted') return 'Execução abortada não entrega CSV';
  if (execution.status === 'cancelled') return 'Execução cancelada não entrega CSV';
  if (outputExpired(execution, now)) {
    const until = execution.output.expires_at ? dateTime(execution.output.expires_at) : '';
    return until ? `O prazo para baixar o CSV acabou em ${until}` : 'O prazo para baixar o CSV acabou';
  }
  return undefined;
}

/** "1.180 linhas · disponível até 28/11/2026 às 15:04". */
export function outputSummary(execution: Execution): string {
  const rows = execution.output.rows;
  const lines = rows === null ? '' : rows === 1 ? '1 linha' : `${count(rows)} linhas`;
  const until = execution.output.expires_at ? `disponível até ${dateTime(execution.output.expires_at)}` : '';
  return [lines, until].filter(Boolean).join(' · ');
}

/** The first 8 characters of the id, as the execution is told apart in the list (mono, estilos.md §7.6). */
export function shortId(id: string): string {
  return id.slice(0, 8);
}

export { countText };
