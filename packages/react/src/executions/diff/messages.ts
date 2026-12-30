import { ApiError, type Schemas } from '../../api';

const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';

/** Error of the summary or of the list of the diff, by `code` (ADR 0008). */
export function diffErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  switch (error.code) {
    case 'no_permission':
      return 'Você não tem permissão para ver as diferenças neste tenant. Peça acesso a um Admin.';
    case 'diff_not_ready':
      return 'A comparação com o que foi entregue ainda não terminou. Tente de novo em instantes.';
    case 'diff_not_found':
      return 'Esta execução não tem comparação com o que foi entregue.';
    case 'not_found':
      return 'Esta execução não existe mais neste tenant.';
    case 'invalid_data':
      return 'A API recusou o filtro escolhido. Volte para todas as diferenças e escolha de novo.';
    case 'invalid_cursor':
      return 'Não foi possível continuar de onde a lista parou. Recarregue as diferenças para ver a lista desde o início.';
    default:
      return error.message;
  }
}

/** Error of **Confirmar entrega**, by `code`. The `reprocessing_outdated` keeps the text of the API (E11-19). */
export function confirmErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  switch (error.code) {
    case 'not_awaiting_confirmation':
      return 'O reprocessamento não está mais aguardando confirmação: alguém já confirmou ou cancelou, ou o prazo acabou. O painel mostra como ele ficou.';
    case 'no_permission':
      return 'Você não tem permissão para confirmar reprocessamentos neste tenant. Peça acesso a um Admin.';
    case 'not_found':
      return 'Esta execução não existe mais neste tenant.';
    default:
      return error.message;
  }
}

/**
 * Error of the cancel that **Reprocessar** does before handing over (D63), by `code`. The cancel of an execution that is
 * no longer waiting (someone confirmed, the deadline passed) fails with `execution_finished`.
 */
export function reprocessCancelErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  switch (error.code) {
    case 'execution_finished':
      return 'O reprocessamento não está mais aguardando confirmação: alguém já confirmou ou o prazo acabou. O painel mostra como ele ficou.';
    case 'no_permission':
      return 'Você não tem permissão para cancelar execuções neste tenant. Peça acesso a um Admin.';
    case 'not_found':
      return 'Esta execução não existe mais neste tenant.';
    default:
      return error.message;
  }
}

/** The code of the `409` that says the old values of the period (or the data of the reprocessing) left the retention (D181). */
export const PREVIOUS_VALUES_CODE = 'previous_values_unavailable';

/** Whether the error is the `409 reprocessing_outdated`: another delivery changed the period after the diff. */
export function isOutdated(error: unknown): error is ApiError {
  return error instanceof ApiError && error.code === 'reprocessing_outdated';
}

/**
 * The execution of the origin that delivered the period again (`outdated_origin` of the `409 reprocessing_outdated`, E14-12);
 * `null` without it (the outdated delivery of the workflow itself) and for a body that is not the one of the contract.
 */
export function outdatedOriginExecutionId(error: unknown): string | null {
  if (!isOutdated(error)) return null;
  const origin = (error.body as { outdated_origin?: unknown } | undefined)?.outdated_origin;
  if (typeof origin !== 'object' || origin === null) return null;
  const { workflow, execution } = origin as Partial<Schemas['OutdatedOrigin']>;
  if (typeof workflow?.id !== 'string' || typeof workflow.name !== 'string') return null;
  return typeof execution?.id === 'string' && execution.id !== '' ? execution.id : null;
}

/** "50 registros", "Mais de 50 registros", always of the filter chosen. */
export function listedText(total: number, hasMore: boolean): string {
  const howMany = total.toLocaleString('pt-BR');
  if (hasMore) return `Mais de ${howMany} registros`;
  return total === 1 ? '1 registro' : `${howMany} registros`;
}

/** Reason beside the buttons of the dialog while the confirmation is in flight (ADR 0064). */
export const CONFIRMING_REASON = 'Aguarde a confirmação da entrega';

/** Reason beside "Cancelar" while **Reprocessar** cancels the reprocessing (ADR 0064). */
export const CANCELLING_PENDING_REASON = 'Aguarde o cancelamento do reprocessamento';

/** The note when the trace of who delivered kept only the minimum (E11-17). */
export const OLD_VALUES_NOTE = 'O trace da execução que entregou guardou só o mínimo: dá para ver o que muda, não os valores antigos.';

/** While the `comparing` runs (E11-17). */
export const COMPARING_TEXT = 'Comparando com o que foi entregue…';

/** The reprocessing that expired in `awaiting_confirmation` (E11-19). */
export const EXPIRED_TEXT = 'Expirou sem confirmação. Nada foi entregue.';
