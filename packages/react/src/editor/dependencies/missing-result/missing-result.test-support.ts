// Support for the tests of the missing result (not a test and not shipped in the package): the `DependencyResultMissing`
// example of the contract (backend/contracts/openapi.yaml), copied as it is.
import type { Schemas } from '../../../api';

export const MISSING_MESSAGE =
  'Ainda não há resultado de Campanha de referência — origem para estes parâmetros. Simule Campanha de referência — origem e calcule de novo.';

export const ORIGIN_ID = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31';

export const MISSING_DEPENDENCY: Schemas['DependencyRef'] = {
  alias: 'campanha',
  workflow_id: ORIGIN_ID,
  workflow_name: 'Campanha de referência — origem',
  version: 1,
  parameters: { periodo: { start: '2026-02-01', end: '2026-02-28' } },
};

/** `409 dependency_result_missing`, with the body of the contract example. */
export function missingResultResponse(): Response {
  return new Response(
    JSON.stringify({
      type: 'about:blank',
      title: 'Conflito',
      status: 409,
      detail: MISSING_MESSAGE,
      code: 'dependency_result_missing',
      dependency: MISSING_DEPENDENCY,
    }),
    { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

/** The routes the **Simular** of the origin calls, and the version definition it reads (one period parameter). */
export const ORIGIN_DEFINITION_ROUTE = `GET /v1/workflows/${ORIGIN_ID}/versions/1/definition`;
export const ORIGIN_PLAN_ROUTE = `POST /v1/workflows/${ORIGIN_ID}/execution-plan`;
export const ORIGIN_SIMULATE_ROUTE = `POST /v1/workflows/${ORIGIN_ID}/simulations`;

export function originDefinition(definition: Schemas['WorkflowDefinition']): Schemas['WorkflowVersionDefinition'] {
  return {
    draft_revision: 5,
    definition: {
      ...definition,
      parameters: [{ name: 'periodo', type: 'period', required: true, list: false, scale: null, default: null, allowed_values: null, description: null }],
    },
  };
}
