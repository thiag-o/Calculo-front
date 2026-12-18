// Support for the Componentizar tests (not a test and not shipped in the package): the group "Pontuação" of the contract
// example with its derived Input of five variables and its two outputs, the draft the API gives back after componentizing
// it, and the answers of the API.
import type { Schemas } from '../../../api';
import { groupedDraft } from '../../groups/groups.test-support';
import { WORKFLOW_ID } from '../../canvas/canvas.test-support';
import { FUNCTION_ID, componentDraft, instance } from '../node/node.test-support';

export { FUNCTION_ID, WORKFLOW_ID };
export const GROUP_ID = 'grp_pontuacao';
export const COMPONENTIZE_ROUTE = `POST /v1/workflows/${WORKFLOW_ID}/draft/componentizations`;

const outside = (name: string, type: Schemas['Symbol']['type'], scale: number | null): Schemas['Symbol'] => ({
  name,
  type,
  scale,
  cardinality: 'linear',
  list: null,
  origin: 'input',
  node_id: null,
  group_id: null,
  scope: null,
});

/**
 * The group "Pontuação" (Elegibilidade and Pontos) reading five variables from outside and giving out `elegivel` and
 * `pontos`; Bônus, outside, reads `pontos`. The draft is on revision 4.
 */
export function pontuacaoDraft(changes: Partial<Schemas['Draft']> = {}): Schemas['Draft'] {
  const base = groupedDraft();
  const nodes = base.definition.root.nodes.map((node) => (node.type === 'group' ? { ...node, outputs: ['elegivel', 'pontos'] } : node));
  return {
    ...base,
    definition: { ...base.definition, root: { ...base.definition.root, nodes } },
    symbols: [
      ...base.symbols,
      outside('quantidade', 'integer', null),
      outside('uf', 'text', null),
      outside('teto_pontos_item', 'decimal', 2),
    ],
    groups: [
      {
        node_id: GROUP_ID,
        inputs: ['categoria', 'quantidade', 'teto_pontos_item', 'uf', 'valor_item'],
        outputs: ['elegivel', 'pontos'],
        order: ['td_elegibilidade', 'calc_pontos'],
      },
    ],
    ...changes,
  };
}

/** The draft of the origin after the componentization: the component, with no version, in the place of the group; revision 5. */
export function componentizedDraft(): Schemas['Draft'] {
  const draft = componentDraft(instance({ ref: { workflow_id: FUNCTION_ID, version: null } }), { revision: 5, workflow_id: WORKFLOW_ID });
  return {
    ...draft,
    problems: [
      {
        code: 'component_without_version',
        message: 'Escolha a versão do componente Pontuação.',
        path: 'root.nodes[0].ref.version',
        node_id: GROUP_ID,
        start: null,
        end: null,
        suggestion: null,
      },
    ],
  };
}

const BRUNO = { id: '8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Bruno Lima' };

/** The `201` of the componentization. */
export function componentizationResult(testCasesRenamed: number, name = 'Pontuação da campanha'): Schemas['ComponentizationResult'] {
  return {
    function: {
      id: FUNCTION_ID,
      name,
      objective: null,
      kind: 'function',
      updated_at: '2026-12-18T10:00:00Z',
      updated_by: BRUNO,
      draft: { revision: 1, updated_at: '2026-12-18T10:00:00Z', updated_by: BRUNO, node_count: 2, problem_count: 0 },
      created_at: '2026-12-18T10:00:00Z',
      created_by: BRUNO,
      published_version: null,
      open_version: null,
      test_case_count: 0,
    },
    draft: { revision: 5, problems: componentizedDraft().problems },
    test_cases_renamed: testCasesRenamed,
  };
}
