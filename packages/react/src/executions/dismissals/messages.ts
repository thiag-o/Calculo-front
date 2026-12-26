import { ApiError, type Schemas } from '../../api';
import { mixedRecordsText } from '../records/labels';
import { FINAL_STATUSES, type Execution, type RecordFailureCode } from '../api';

const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';

/** The permission of **Ignorar com justificativa** (epic 11, ADR 0046). */
export const DISMISS_PERMISSION = 'errors.ignore';

/** The justification is from 10 to 500 characters, not blank (contract `DismissalRequest`). */
export const JUSTIFICATION_MIN_LENGTH = 10;
export const JUSTIFICATION_MAX_LENGTH = 500;

/** The most records a dismissal takes by key (`result_keys`, 1 to 1.000 in the contract). */
export const DISMISS_KEYS_LIMIT = 1000;

/** The note of the modal (E11-21). */
export const DISMISS_NOTE = 'Não dá para desfazer. Fica registrado quem, quando e por quê.';

/** The reason beside the disabled "Cancelar" while the dismissal is sent (estilos.md §14). */
export const SENDING_REASON = 'Aguarde o envio da justificativa';

/** Why the main button is disabled while the justification is empty, blank or short (estilos.md §14). */
export const SHORT_JUSTIFICATION_REASON = `Escreva ao menos ${JUSTIFICATION_MIN_LENGTH} caracteres na justificativa.`;

/** Why the main button is disabled while the justification is above the limit (estilos.md §14). */
export const LONG_JUSTIFICATION_REASON = `A justificativa passa de ${JUSTIFICATION_MAX_LENGTH} caracteres. Encurte o texto.`;

/** Why the main button is disabled when the group has no record with error left (estilos.md §14). */
export const EMPTY_GROUP_REASON = 'Não há registros com erro neste grupo para ignorar.';

/** The same, in the group of the blocked records (E13-48). */
export const EMPTY_BLOCKED_GROUP_REASON = 'Não há registros bloqueados neste grupo para ignorar.';

/**
 * The length the API counts: code points of the text without the blanks of the ends (Python `len(text.strip())`,
 * backend/src/fluxo/executions/domain/dismissal.py:57-62). `String.length` counts UTF-16 units, which doubles an emoji.
 */
export function justificationLength(text: string): number {
  return [...text.trim()].length;
}

/**
 * Whether **Ignorar com justificativa** applies to the execution: one that is not a simulation and has finished (`409
 * execution_not_reprocessable` and `409 execution_not_finished` otherwise).
 */
export function canDismiss(execution: Pick<Execution, 'mode' | 'status'>): boolean {
  return execution.mode !== 'simulation' && FINAL_STATUSES.includes(execution.status);
}

/** "1.234". */
function count(value: number): string {
  return value.toLocaleString('pt-BR');
}

/** The title when every record of the target was refused or left the group: nothing is left to ignore. */
export const NOTHING_TO_DISMISS_TITLE = 'Não há registros com erro para ignorar';
export const NOTHING_BLOCKED_TO_DISMISS_TITLE = 'Não há registros bloqueados para ignorar';

/**
 * "Ignorar 12 registros com erro?" (E11-21), "… bloqueados?" when all of them are blocked and "Ignorar 2 registros?" with
 * both (the scope says how many of each); with no record left, the phrase that says so (with `blocked` above zero, the one
 * of the blocked records: what was chosen was only blocked).
 */
export function dismissTitle(total: number, blocked = 0): string {
  if (total === 0) return blocked > 0 ? NOTHING_BLOCKED_TO_DISMISS_TITLE : NOTHING_TO_DISMISS_TITLE;
  const noun = total === 1 ? '1 registro' : `${count(total)} registros`;
  if (blocked === 0) return `Ignorar ${noun} com erro?`;
  if (blocked >= total) return `Ignorar ${noun} ${total === 1 ? 'bloqueado' : 'bloqueados'}?`;
  return `Ignorar ${noun}?`;
}

/** What the modal ignores: one error group (every record with that error in that block) or the chosen records. */
export type DismissTarget =
  | {
      kind: 'group';
      /** The block; `null` in the batch source and in the key errors. */
      nodeId: string | null;
      code: RecordFailureCode;
      /** How the group reads in the panel ("Fator da categoria" or "Fonte do lote"). */
      label: string;
      /** How many records the panel counts in the group. */
      count: number;
    }
  | {
      kind: 'keys';
      /** The `result_key` of the chosen records with error or blocked. */
      resultKeys: readonly string[];
      /** Which of them are blocked (E13-48); absent: none. */
      blockedKeys?: ReadonlySet<string>;
    };

/**
 * The target with what the execution says now: a group counts the records it has at this moment (it may have lost some to
 * another person), not the ones it had when the modal opened; a group that is gone counts none. A choice by keys is kept.
 */
export function currentTarget(target: DismissTarget, execution: Pick<Execution, 'error_groups'>): DismissTarget {
  if (target.kind !== 'group') return target;
  const group = execution.error_groups?.find((candidate) => candidate.node_id === target.nodeId && candidate.code === target.code);
  return { ...target, count: group?.count ?? 0 };
}

/** How many records the target ignores, as far as the screen knows. */
export function targetCount(target: DismissTarget): number {
  return target.kind === 'group' ? target.count : target.resultKeys.length;
}

/** How many of the records of the target are blocked: the whole `dependency_blocked` group, or the blocked keys. */
export function targetBlocked(target: DismissTarget): number {
  if (target.kind === 'group') return target.code === 'dependency_blocked' ? target.count : 0;
  return target.resultKeys.filter((key) => target.blockedKeys?.has(key)).length;
}

/** "Os 12 registros do grupo Fator da categoria · multiple_rows." or "Os 3 registros com erro selecionados." */
export function scopeText(target: DismissTarget, onlyBlocked = false): string {
  const total = targetCount(target);
  if (total === 0) {
    if (target.kind === 'group') {
      const kind = target.code === 'dependency_blocked' ? 'bloqueados' : 'com erro';
      return `O grupo ${target.label} · ${target.code} não tem mais registros ${kind}.`;
    }
    return `Os registros escolhidos foram recusados ou já não estão ${onlyBlocked ? 'bloqueados' : 'com erro'}. Escolha outros registros.`;
  }
  if (target.kind === 'group') {
    const what = total === 1 ? 'O registro' : `Os ${count(total)} registros`;
    return `${what} do grupo ${target.label} · ${target.code}.`;
  }
  const blocked = targetBlocked(target);
  if (blocked > 0 && blocked < total) return `${mixedRecordsText(total - blocked, blocked)}.`;
  const kind = blocked === 0 ? 'com erro' : total === 1 ? 'bloqueado' : 'bloqueados';
  return total === 1 ? `O registro ${kind} selecionado.` : `Os ${count(total)} registros ${kind} selecionados.`;
}

/** The body of the request for a target and a justification (the contract wants `error_group` or `result_keys`, never both). */
export function dismissalBody(target: DismissTarget, justification: string): Schemas['DismissalRequest'] {
  return target.kind === 'group'
    ? { error_group: { node_id: target.nodeId, code: target.code }, justification }
    : { result_keys: [...target.resultKeys], justification };
}

/**
 * Why **Ignorar com justificativa** of the selection is disabled: nothing chosen or above the limit (estilos.md §14).
 * `blocked` is how many of the chosen ones are blocked: only blocked say "registro bloqueado", both say how many of each
 * (E13-48). With `total` zero, `blocked` above zero says that what was chosen was only blocked.
 */
export function selectionDismissReason(total: number, blocked = 0): string | undefined {
  const limit = count(DISMISS_KEYS_LIMIT);
  if (total === 0) return `Selecione ao menos um registro ${blocked > 0 ? 'bloqueado' : 'com erro'} para ignorar.`;
  if (total <= DISMISS_KEYS_LIMIT) return undefined;
  if (blocked === 0) return `Selecione no máximo ${limit} registros com erro para ignorar.`;
  if (blocked >= total) return `Selecione no máximo ${limit} registros bloqueados para ignorar.`;
  return `Selecione no máximo ${limit} registros para ignorar (${mixedRecordsText(total - blocked, blocked)}).`;
}

/** "1 registro ignorado com justificativa" / "12 registros ignorados com justificativa" (the subtitle of **Ignorados**). */
export function dismissedSummary(total: number): string {
  return total === 1 ? '1 registro ignorado com justificativa' : `${count(total)} registros ignorados com justificativa`;
}

/** The keys the API refused in a `409 record_not_failed` (up to 100), or none. */
export function refusedKeys(error: unknown): readonly string[] {
  if (!(error instanceof ApiError) || error.code !== 'record_not_failed') return [];
  const keys = (error.body as Partial<Schemas['ResultKeysProblem']> | undefined)?.result_keys;
  return Array.isArray(keys) ? keys.filter((key): key is string => typeof key === 'string') : [];
}

/** The most keys the API lists in a `409 record_not_failed` (`ResultKeysProblem.result_keys`, "até 100"). */
export const REFUSED_KEYS_LISTED = 100;

/**
 * "1 registro foi recusado." / "3 registros foram recusados e saíram da seleção." The API lists at most 100 keys, so with 100
 * the real total is not known: "Pelo menos 100 registros foram recusados".
 */
export function refusedText(refused: number, leftSelection: boolean): string {
  const what =
    refused === 1
      ? '1 registro foi recusado'
      : refused >= REFUSED_KEYS_LISTED
        ? `Pelo menos ${count(refused)} registros foram recusados`
        : `${count(refused)} registros foram recusados`;
  if (!leftSelection) return `${what}.`;
  return `${what} e ${refused === 1 ? 'saiu' : 'saíram'} da seleção.`;
}

export interface DismissErrorMessage {
  title: string;
  message: string;
  /** What the API said about the justification field, when it is the only problem. */
  justification?: string;
}

/** What went wrong with the dismissal, by `code` (ADR 0008); the text is the one of the API (E11-21). */
export function dismissErrorMessage(error: unknown): DismissErrorMessage {
  const title = 'Não foi possível ignorar os registros';
  if (!(error instanceof ApiError)) return { title, message: UNKNOWN_MESSAGE };
  switch (error.code) {
    case 'record_not_failed':
      return { title: 'Alguns registros não estão com erro', message: error.message };
    case 'unknown_records':
      return { title: 'Registros que não são desta execução', message: error.message };
    case 'execution_not_finished':
      return { title: 'A execução ainda não terminou', message: error.message };
    case 'execution_not_reprocessable':
      return { title: 'Simulação não tem o que ignorar', message: error.message };
    case 'invalid_data': {
      const justification = error.fields.justification;
      return justification ? { title, message: error.message, justification } : { title, message: error.message };
    }
    case 'no_permission':
      return { title, message: 'Você não tem permissão para ignorar registros neste tenant. Peça acesso a um Admin.' };
    default:
      return { title, message: error.message };
  }
}

/** Why the list of the dismissals could not be read, by `code` (ADR 0008). */
export function dismissalsErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  switch (error.code) {
    case 'no_permission':
      return 'Você não tem permissão para ver as execuções neste tenant. Peça acesso a um Admin.';
    case 'invalid_cursor':
      return 'Não foi possível continuar de onde a lista parou. Recarregue a lista para vê-la desde o início.';
    default:
      return error.message;
  }
}
