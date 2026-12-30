// The texts of the screen (pt-BR). Reasons, refusals and errors come from the API (E14-45).
import { ApiError, NO_CONNECTION_CODE, type Schemas } from '../../api';
import type { BadgeTone } from '../../design-system';

export type Dependent = Schemas['ExecutionDependent'];

/** The largest choice one request takes (contract). */
export const PROPAGATION_LIMIT = 20;
export const NONE_SELECTED_REASON = 'Selecione ao menos um dependente pronto.';
export const TOO_MANY_REASON = 'Selecione até 20 por vez.';
export const SENDING_REASON = 'Aguarde o envio do pedido';
export const PROPAGATION_NOTE = 'O Fluxo simula primeiro. Nada é entregue sem a sua confirmação em cada um.';
export const USES_STATE_TEXT = 'Usa Estado';
const GENERIC_ERROR = 'Não foi possível concluir agora. Tente de novo em instantes.';

/** The badge of each state (estilos.md §7.4): the word says it, the color only repeats. */
export const DEPENDENT_STATUS: Readonly<Record<Schemas['DependentStatus'], { label: string; tone: BadgeTone }>> = {
  ready: { label: 'Pronto', tone: 'green' },
  pending: { label: 'Pendente', tone: 'amber' },
  blocked: { label: 'Impedido', tone: 'red' },
  up_to_date: { label: 'Em dia', tone: 'gray' },
};

function number(value: number): string {
  return value.toLocaleString('pt-BR');
}

export function keptUntilText(when: string): string {
  return `O resultado fica guardado até ${when}.`;
}

export function failedText(count: number, workflow: string): string {
  return count === 1
    ? `1 registro de ${workflow} falhou: os registros que dependem dele ficam com a entrega anterior.`
    : `${number(count)} registros de ${workflow} falharam: os registros que dependem deles ficam com a entrega anterior.`;
}

export function removedText(count: number, workflow: string): string {
  return count === 1
    ? `1 registro saiu do resultado de ${workflow}. Nos dependentes, ele conta como não encontrado.`
    : `${number(count)} registros saíram do resultado de ${workflow}. Nos dependentes, eles contam como não encontrados.`;
}

/** "Entregue com a v1; vai rodar a v2", "Entregue com a v1" or "Vai rodar a v2"; empty without any version. */
export function versionsText({ delivered_version: delivered, version }: Dependent): string {
  if (delivered === null) return version === null ? '' : `Vai rodar a v${number(version)}`;
  const was = `Entregue com a v${number(delivered)}`;
  return version === null || version === delivered ? was : `${was}; vai rodar a v${number(version)}`;
}

/** "A", "A e B", "A, B e C". */
function namesText(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

/** What a `ready` item also does, or leaves behind. */
export function warningTexts({ status, also_runs: also, stays_behind: behind }: Dependent): string[] {
  if (status !== 'ready') return [];
  return [
    ...(also.length > 0 ? [`Também vai calcular ${namesText(also.map((item) => item.name))}, sem entregar.`] : []),
    ...(behind.length > 0 ? [`${namesText(behind.map((item) => item.name))} ${behind.length === 1 ? 'continua' : 'continuam'} com o resultado anterior.`] : []),
  ];
}

export function selectedCountText(count: number): string {
  return count === 1 ? '1 selecionado' : `${number(count)} selecionados`;
}

export function selectionReason(count: number): string | undefined {
  if (count === 0) return NONE_SELECTED_REASON;
  return count > PROPAGATION_LIMIT ? TOO_MANY_REASON : undefined;
}

export function dialogTitle(count: number): string {
  return count === 1 ? 'Reprocessar 1 dependente?' : `Reprocessar ${number(count)} dependentes?`;
}

/** The message of a failed read or request: the text of the API; a network failure has a text of its own in the request. */
export function listErrorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : GENERIC_ERROR;
}

export function requestErrorMessage(error: unknown): string {
  return error instanceof ApiError && error.code !== NO_CONNECTION_CODE ? error.message : GENERIC_ERROR;
}

export function isNotPropagatable(error: unknown): error is ApiError {
  return error instanceof ApiError && error.code === 'not_propagatable';
}

/** The `newest_execution` of a `409 not_propagatable`; `null` when no execution delivered the period. */
export function newestExecutionOf(error: ApiError): string | null {
  const newest: unknown = error.body?.newest_execution;
  return typeof newest === 'object' && newest !== null && 'id' in newest && typeof newest.id === 'string' ? newest.id : null;
}
