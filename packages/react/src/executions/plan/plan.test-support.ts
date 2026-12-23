// Support for the plan tests (not a test and not shipped in the package): the plan examples of the contract (C4,
// `components.examples.ExecutionPlan*` of backend/contracts/openapi.yaml), copied as they are.
import type { Schemas } from '../../api';

type Item = Schemas['ExecutionPlanItem'];

const ORIGIN = { id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31', name: 'Campanha de referência — origem' };
const FEBRUARY = { periodo: { start: '2026-02-01', end: '2026-02-28' } };
const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d03';

const NO_RESULT = { execution_id: null, finished_at: null, records_failed: null, code: null, message: null } as const;

export const RUN_AND_DELIVER: Item = { workflow: ORIGIN, version: 1, action: 'run_and_deliver', ...NO_RESULT, parameters: FEBRUARY };

export const REUSE: Item = {
  workflow: ORIGIN,
  version: 1,
  action: 'reuse',
  ...NO_RESULT,
  execution_id: EXECUTION_ID,
  finished_at: '2026-03-02T14:02:00Z',
  records_failed: 2,
  parameters: FEBRUARY,
};

export const JOIN: Item = { workflow: ORIGIN, version: 1, action: 'join', ...NO_RESULT, execution_id: EXECUTION_ID, parameters: FEBRUARY };

export const RUN_ONLY: Item = { workflow: ORIGIN, version: 2, action: 'run_only', ...NO_RESULT, parameters: FEBRUARY };

export const BLOCKED_MESSAGE =
  'Campanha de referência — orçamento usa Estado e não tem resultado válido para estes parâmetros. Reprocesse Campanha de referência — orçamento e dispare de novo.';

export const BLOCKED: Item = {
  workflow: { id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e33', name: 'Campanha de referência — orçamento' },
  version: 1,
  action: 'blocked',
  ...NO_RESULT,
  code: 'dependency_needs_execution',
  message: BLOCKED_MESSAGE,
  parameters: FEBRUARY,
};

/** The plan answer of a list of origins (`ExecutionPlan`). */
export function planOf(...items: Item[]): Schemas['ExecutionPlan'] {
  return { items };
}

/** The moment of `REUSE.finished_at` as the dialog writes it (the browser's time zone). */
export function reuseWhen(): string {
  const moment = new Date(REUSE.finished_at!);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${two(moment.getDate())}/${two(moment.getMonth() + 1)} às ${two(moment.getHours())}:${two(moment.getMinutes())}`;
}
