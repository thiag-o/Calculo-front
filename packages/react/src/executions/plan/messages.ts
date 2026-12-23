import type { Schemas } from '../../api';

/** One origin of the plan (generated from the contract). */
export type ExecutionPlanItem = Schemas['ExecutionPlanItem'];

/** The title of the section. */
export const ORIGINS_TITLE = 'Origens';

/** The failure of the plan: the trigger stays possible, because the server resolves everything again (E13-46). */
export const PLAN_FAILURE = 'Não foi possível ver as origens. O disparo continua possível.';

/** Used only if a `blocked` item came without `message` (the contract says it always has one). */
const BLOCKED_FALLBACK = 'Uma das origens está bloqueada.';

const TWO_DIGITS = 2;

function two(value: number): string {
  return String(value).padStart(TWO_DIGITS, '0');
}

/** "01/12 às 02:00" (estilos.md §10), in the browser's time zone; the raw text when the date is not valid. */
export function whenText(iso: string): string {
  const moment = new Date(iso);
  if (Number.isNaN(moment.getTime())) return iso;
  return `${two(moment.getDate())}/${two(moment.getMonth() + 1)} às ${two(moment.getHours())}:${two(moment.getMinutes())}`;
}

/** "1 registro com erro na origem." / "3 registros com erro na origem.". */
export function failedRecordsText(count: number): string {
  return `${count.toLocaleString('pt-BR')} ${count === 1 ? 'registro' : 'registros'} com erro na origem.`;
}

/** "v2": the version of the origin. */
export function versionText(version: number): string {
  return `v${version.toLocaleString('pt-BR')}`;
}

/**
 * What the trigger does with the origin (E13-10 to E13-14). A `blocked` item says it with the message of the API
 * (E13-50: no copy of it here).
 */
export function actionText(item: ExecutionPlanItem): string {
  switch (item.action) {
    case 'reuse': {
      const reused = item.finished_at === null ? 'Reaproveita o resultado pronto.' : `Reaproveita o resultado de ${whenText(item.finished_at)}.`;
      const failed = item.records_failed ?? 0;
      return failed > 0 ? `${reused} ${failedRecordsText(failed)}` : reused;
    }
    case 'join':
      return 'Já está rodando. O resultado dela será usado.';
    case 'run_and_deliver':
      return 'Vai rodar e entregar o CSV dela.';
    case 'run_only':
      return 'Vai rodar sem entregar.';
    case 'blocked':
      return blockedMessage(item);
  }
}

/** The message of a `blocked` item, as the API wrote it. */
export function blockedMessage(item: ExecutionPlanItem): string {
  return item.message ?? BLOCKED_FALLBACK;
}

/** Why the trigger is disabled: the message of the first `blocked` origin; `undefined` when none is. */
export function blockedReason(items: readonly ExecutionPlanItem[] | undefined): string | undefined {
  const blocked = items?.find((item) => item.action === 'blocked');
  return blocked ? blockedMessage(blocked) : undefined;
}
