import { ApiError, type Schemas } from '../../api';

const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';

/**
 * What to do after each abort reason (estilos.md §10: the error says what happened and what to do). What happened is the
 * fixed message of the API (`abort_reason.message`); this is the next step.
 */
export const ABORT_GUIDANCE: Readonly<Partial<Record<Schemas['AbortReason'], string>>> = {
  error_limit_exceeded: 'Veja os erros agrupados abaixo, corrija a causa no workflow ou nos dados e execute o lote de novo.',
  source_unavailable: 'Confira se a conexão da fonte está no ar e execute o lote de novo.',
  schema_drift: 'Ajuste o dataset e as variáveis no catálogo e execute o lote de novo.',
  source_read_denied: 'Peça a quem administra a origem a permissão de leitura para o usuário da conexão e execute o lote de novo.',
  parameter_table_rows: 'Deixe a tabela de parâmetros com exatamente uma linha e execute o lote de novo.',
  connection_not_allowed: 'Ajuste a conexão da fonte no catálogo (TLS ou destino) e execute o lote de novo.',
  excel_file_unreadable: 'Envie o arquivo Excel de novo no catálogo e execute o lote de novo.',
  duplicate_record_key: 'Corrija a origem ou a chave do registro no workflow e execute o lote de novo.',
  state_initial_value: 'Confira o valor inicial do estado (a consulta ao dataset ou o valor fixo) e execute o lote de novo. O estado não mudou.',
  catalog_changed: 'Publique uma versão nova do workflow, com o catálogo de hoje, e execute o lote de novo.',
  // `dependency_failed` and `dependency_result_unavailable` (epic 13) have only the message of the API.
  internal_error: 'Execute o lote de novo. Se voltar a acontecer, avise o suporte com o id desta execução.',
};

/** Error of the execution itself, by `code` (ADR 0008). */
export function executionErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  switch (error.code) {
    case 'not_found':
      return 'Esta execução não existe neste tenant. Volte à lista de execuções e escolha outra.';
    case 'no_permission':
      return 'Você não tem permissão para ver as execuções neste tenant. Peça acesso a um Admin.';
    case 'invalid_data':
      return 'O endereço desta execução não é válido. Volte à lista de execuções e escolha outra.';
    default:
      return error.message;
  }
}

/** Whether trying again can help (a missing or forbidden execution stays so). */
export function canRetryExecution(error: unknown): boolean {
  return !(error instanceof ApiError && ['not_found', 'no_permission', 'invalid_data'].includes(error.code));
}

/** Error of the cancel request, by `code`. */
export function cancelErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  switch (error.code) {
    case 'execution_finished':
      return 'A execução terminou antes do pedido de cancelamento. O painel mostra como ela ficou.';
    case 'no_permission':
      return 'Você não tem permissão para cancelar execuções neste tenant. Peça acesso a um Admin.';
    case 'not_found':
      return 'Esta execução não existe mais neste tenant.';
    default:
      return error.message;
  }
}

/** Error of the CSV download, by `code`. */
export function downloadErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  switch (error.code) {
    case 'output_expired':
      return 'O prazo para baixar o CSV acabou e o arquivo foi apagado. Execute o lote de novo para gerar outro arquivo.';
    case 'output_not_available':
      return 'Esta execução não tem arquivo para baixar. Execuções abortadas, canceladas ou ainda em andamento não entregam CSV.';
    case 'no_permission':
      return 'Você não tem permissão para baixar o CSV neste tenant. Peça acesso a um Admin.';
    default:
      return error.message;
  }
}

/** The phases before the calculation starts: nothing was calculated yet when the execution is cancelled in them. */
const BEFORE_CALCULATION: readonly Schemas['ExecutionStatus'][] = ['awaiting_dependencies', 'pre_validating', 'awaiting_decision'];

/** Added to the cancel dialog while an origin this execution triggered still runs (E13-17). */
const TRIGGERED_ORIGINS_NOTE = 'As execuções que esta disparou, e que ninguém mais espera, também serão canceladas.';

/** A calculation for another workflow has neither CSV nor delivery (E13-49): what is lost says so without them. */
function lostText(status: Schemas['ExecutionStatus'], mode: Schemas['ExecutionMode']): string {
  const before = BEFORE_CALCULATION.includes(status);
  if (mode === 'dependency') {
    return before
      ? 'Nada foi calculado ainda. Não é possível desfazer.'
      : 'Os registros já calculados são descartados. Não é possível desfazer.';
  }
  return before
    ? 'Nada foi calculado ainda e a execução não gera CSV. Não é possível desfazer.'
    : 'Os registros já calculados não são entregues e a execução não gera CSV. Não é possível desfazer.';
}

/** What the cancel dialog says is lost, by the phase, the mode and the origins the execution triggered. */
export function cancelDescription(status: Schemas['ExecutionStatus'], mode: Schemas['ExecutionMode'], cancelsOrigins: boolean): string {
  const lost = lostText(status, mode);
  return cancelsOrigins ? `${lost} ${TRIGGERED_ORIGINS_NOTE}` : lost;
}

/** Reason beside the disabled buttons while the cancel request is in flight (ADR 0064). */
export const CANCELLING_REASON = 'Aguarde o pedido de cancelamento';

/** Error of "Prosseguir" on the pre-validation alert, by `code`. */
export function proceedErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  switch (error.code) {
    case 'not_awaiting_decision':
      return 'A execução não está mais aguardando decisão: alguém já decidiu ou o prazo acabou. O painel mostra como ela ficou.';
    case 'no_permission':
      return 'Você não tem permissão para decidir sobre esta execução neste tenant. Peça acesso a um Admin.';
    case 'not_found':
      return 'Esta execução não existe mais neste tenant.';
    default:
      return error.message;
  }
}

/** Reason beside "Cancelar" while "Prosseguir" is in flight. */
export const PROCEEDING_REASON = 'Aguarde a resposta do Prosseguir';
