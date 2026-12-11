import { ApiError, type Schemas } from '../../api';

const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';

/** Why "Executar lote" is disabled while the workflow has no published version (estilos.md §14). */
export const NO_PUBLISHED_REASON = 'Publique uma versão para executar o lote.';

/** The note on what runs (E10-12). */
export const VERSION_NOTE = 'Executa a versão publicada. Mudanças feitas no rascunho depois não entram nesta execução.';

/** "Versão 2", at the top of the dialog: the version the batch runs. */
export function versionTitle(number: number): string {
  return `Versão ${number.toLocaleString('pt-BR')}`;
}

/** Why the workflow or its published version could not be read, by `code` (ADR 0008). */
export function readErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  switch (error.code) {
    case 'no_permission':
      return 'Você não tem permissão para ver este workflow. Peça acesso a um Admin.';
    case 'not_found':
      return 'Este workflow não existe mais. Ele pode ter sido removido por outra pessoa.';
    default:
      return error.message;
  }
}

export interface TriggerErrorMessage {
  title: string;
  message: string;
}

/** An execution of the same scope, delivered or still running (generated from the contract). */
export type OverlappingExecution = Schemas['OverlappingExecution'];

/** The code of the `409` that says the same scope was already delivered or is running (E7-6). */
export const OVERLAP_CODE = 'scope_already_delivered';

/** The note on a scope already delivered (E7-22). */
export const OVERLAP_TITLE = 'Este escopo já foi entregue';
export const OVERLAP_MESSAGE = 'Executar de novo entrega tudo outra vez, com uma revisão nova.';
/** With `executions.reprocess` (E11-18): what **Reprocessar** does instead. */
export const OVERLAP_REPROCESS_MESSAGE =
  'Reprocessar parte da execução mais recente: simula primeiro e entrega só o que mudou, depois da sua confirmação.';

/** The executions of the same scope in a `scope_already_delivered`, newest first (at most 5); `null` for any other error. */
export function overlappingFrom(error: unknown): OverlappingExecution[] | null {
  if (!(error instanceof ApiError) || error.code !== OVERLAP_CODE) return null;
  const overlapping = (error.body as Partial<Schemas['TriggerConflictProblem']> | undefined)?.overlapping;
  return Array.isArray(overlapping) ? overlapping : [];
}

/** "01/12 às 02:00" (estilos.md §10), in the browser's time zone; the raw text when the date is not valid. */
export function overlapWhen(iso: string): string {
  const moment = new Date(iso);
  if (Number.isNaN(moment.getTime())) return iso;
  const two = (value: number) => String(value).padStart(2, '0');
  return `${two(moment.getDate())}/${two(moment.getMonth() + 1)} às ${two(moment.getHours())}:${two(moment.getMinutes())}`;
}

/** Who started an overlapping execution: the person or, when a schedule did, "Agendada". */
export function overlapOrigin(execution: OverlappingExecution): string {
  if (execution.triggered_by) return `por ${execution.triggered_by.name}`;
  return execution.schedule ? `Agendada (${execution.schedule.name})` : 'Agendada';
}

/** The version the API says is the published one now (`current_version` of a `published_version_changed`), if it came. */
export function currentVersionOf(error: unknown): number | null {
  if (!(error instanceof ApiError)) return null;
  const version = (error.body as Partial<Schemas['TriggerConflictProblem']> | undefined)?.current_version;
  return typeof version === 'number' ? version : null;
}

/**
 * What went wrong with the trigger, by `code` (ADR 0008). `missing_parameter` and `invalid_parameter` go to the
 * parameter field, not here.
 */
export function triggerErrorMessage(error: unknown): TriggerErrorMessage {
  const title = 'Não foi possível executar o lote';
  if (!(error instanceof ApiError)) return { title, message: UNKNOWN_MESSAGE };
  switch (error.code) {
    case 'published_version_changed': {
      const current = currentVersionOf(error);
      return {
        title: 'A versão publicada mudou',
        message:
          current === null
            ? 'A versão publicada mudou. Confira e execute de novo.'
            : `A versão publicada mudou para a v${current.toLocaleString('pt-BR')}. Confira e execute de novo.`,
      };
    }
    case 'no_published_version':
      return {
        title: 'Este workflow não tem versão publicada',
        message: NO_PUBLISHED_REASON,
      };
    case 'no_batch_source':
      return {
        title: 'Este workflow não tem fonte do lote',
        message: 'A execução em lote lê os registros da fonte do lote. Escolha a fonte do lote no painel do workflow, salve e execute de novo.',
      };
    case 'no_permission':
      return { title, message: 'Você não tem permissão para executar este workflow. Peça acesso a um Admin.' };
    case 'not_found':
      return { title, message: 'Este workflow não existe mais. Ele pode ter sido removido por outra pessoa.' };
    default:
      return { title, message: error.message };
  }
}
