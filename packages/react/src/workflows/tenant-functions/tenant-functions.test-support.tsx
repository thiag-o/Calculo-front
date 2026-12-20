// Support for the tenant-functions tests (not a test and not shipped in the package): the contract examples of the
// interface, the usages and the list of components. The API and the providers come from the Overview support.
import type { Schemas } from '../../api';

export { API, EDITOR_PERMISSIONS, json, pendingResponse, problem, renderScreen, simulateApi, testQueryClient } from '../overview/overview.test-support';
export type { SimulatedApi } from '../overview/overview.test-support';

export const FUNCTION_ID = '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d21';

/** Contract example `ComponentInterface`: 5 inputs ("categoria" feeds a source) and 2 outputs. */
export const INTERFACE: Schemas['ComponentInterface'] = {
  workflow_id: FUNCTION_ID,
  version: 1,
  inputs: [
    { name: 'categoria', type: 'text', scale: null, cardinality: 'linear', fields: [], feeds_source: true },
    { name: 'quantidade', type: 'integer', scale: null, cardinality: 'linear', fields: [], feeds_source: false },
    { name: 'teto_pontos_item', type: 'decimal', scale: 2, cardinality: 'linear', fields: [], feeds_source: false },
    { name: 'uf', type: 'text', scale: null, cardinality: 'linear', fields: [], feeds_source: false },
    { name: 'valor_item', type: 'decimal', scale: 2, cardinality: 'linear', fields: [], feeds_source: false },
  ],
  outputs: [
    { name: 'elegivel', type: 'boolean', scale: null },
    { name: 'pontos', type: 'decimal', scale: 2 },
  ],
};

/** Contract example `WorkflowUsages`: a copy pinned in v1 (draft and published) while the latest version is 2. */
export const USAGES: Schemas['WorkflowUsages'] = {
  latest_version: 2,
  items: [
    {
      relation: 'contains',
      alias: null,
      workflow: { id: '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d22', name: 'Campanha de referência — componente', kind: 'batch' },
      node_id: 'grp_pontuacao',
      node_name: 'Pontuação',
      draft_version: 1,
      published_version: 1,
    },
  ],
};

/** Contract example `ComponentSummaryList`. */
export const COMPONENTS: Schemas['ComponentSummaryList'] = {
  items: [
    {
      workflow_id: FUNCTION_ID,
      name: 'Pontuação da campanha',
      objective: 'Pontos de um item da nota pela categoria, pelo valor, pela quantidade e pela UF.',
      published_version: { number: 2, message: 'Regra 4 do Multiplicador em 1,25.', published_at: '2026-12-13T15:00:00Z' },
      inputs_count: 5,
      outputs_count: 2,
    },
  ],
  next_cursor: null,
};
