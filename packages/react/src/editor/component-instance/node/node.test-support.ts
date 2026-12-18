// Support for the tests of the component instance (not a test and not shipped in the package): the "Pontuação" example of the
// contract (a function with 5 inputs, 2 outputs and 4 nodes), a batch workflow that uses it, and the answers of the API for
// the name of the function and for the definition of its versions.
import type { Schemas } from '../../../api';
import { exampleDraft } from '../../canvas/canvas.test-support';
import type { WorkflowDefinition } from '../../draft';

type Node = WorkflowDefinition['root']['nodes'][number];
export type ComponentInstance = Extract<Node, { type: 'component' }>;

/** The function workflow "pontuacao" and the other one it uses inside (two levels). */
export const FUNCTION_ID = '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d21';
export const INNER_FUNCTION_ID = '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d22';
export const INSTANCE_ID = 'grp_pontuacao';

const base = { description: null, position: { x: 0, y: 0 } };

/** The instance of the contract example: "Pontuação", `ref` version 1, 5 inputs linked by name and 2 outputs. */
export function instance(changes: Partial<ComponentInstance> = {}): ComponentInstance {
  return {
    ...base,
    id: INSTANCE_ID,
    type: 'component',
    name: 'Pontuação',
    position: { x: 480, y: 0 },
    collapsed: true,
    ref: { workflow_id: FUNCTION_ID, version: 1 },
    inputs: [
      { name: 'categoria', variable: 'categoria' },
      { name: 'valor_item', variable: 'valor_item' },
      { name: 'quantidade', variable: 'quantidade' },
      { name: 'uf', variable: 'uf' },
      { name: 'teto_pontos_item', variable: 'teto_pontos_item' },
    ],
    outputs: [
      { field: 'elegivel', name: 'elegivel' },
      { field: 'pontos', name: 'pontos' },
    ],
    ...changes,
  };
}

const symbol = (
  name: string,
  type: Schemas['Symbol']['type'],
  scale: number | null,
  origin: Schemas['SymbolOrigin'],
  nodeId: string | null,
): Schemas['Symbol'] => ({ name, type, scale, cardinality: 'linear', list: null, origin, node_id: nodeId, group_id: null, scope: null });

/**
 * A batch workflow with the instance, five declared inputs and a Calculation "Bônus" that reads the output `pontos`. The
 * analysis gives the instance's outputs the origin `component`.
 */
export function componentDraft(node: ComponentInstance = instance(), changes: Partial<Schemas['Draft']> = {}): Schemas['Draft'] {
  const base = exampleDraft();
  const bonus: Node = {
    id: 'calc_bonus',
    type: 'calculation',
    name: 'Bônus',
    description: null,
    position: { x: 960, y: 0 },
    expression: 'pontos * 2',
    output: { name: 'bonus', type: 'decimal', scale: 2 },
    rounding_mode: null,
    error_policy: null,
    default_value: null,
  };
  return {
    ...base,
    definition: {
      ...base.definition,
      root: {
        ...base.definition.root,
        inputs: [
          { name: 'categoria', cardinality: 'linear', type: 'text', scale: null },
          { name: 'valor_item', cardinality: 'linear', type: 'decimal', scale: 2 },
          { name: 'quantidade', cardinality: 'linear', type: 'integer', scale: null },
          { name: 'uf', cardinality: 'linear', type: 'text', scale: null },
          { name: 'teto_pontos_item', cardinality: 'linear', type: 'decimal', scale: 2 },
        ],
        nodes: [node, bonus],
        output: { fields: [{ name: 'bonus', variable: 'bonus' }] },
      },
    },
    symbols: [
      symbol('categoria', 'text', null, 'input', null),
      symbol('valor_item', 'decimal', 2, 'input', null),
      symbol('quantidade', 'integer', null, 'input', null),
      symbol('uf', 'text', null, 'input', null),
      symbol('teto_pontos_item', 'decimal', 2, 'input', null),
      symbol('elegivel', 'boolean', null, 'component', node.id),
      symbol('pontos', 'decimal', 2, 'component', node.id),
      symbol('bonus', 'decimal', 2, 'calculation', 'calc_bonus'),
    ],
    dependencies: [{ node_id: node.id, reads: node.inputs.map((input) => input.variable) }, { node_id: 'calc_bonus', reads: ['pontos'] }],
    order: [node.id, 'calc_bonus'],
    components: [
      {
        node_id: node.id,
        workflow_id: node.ref.workflow_id,
        workflow_name: 'pontuacao',
        version: node.ref.version,
        latest_version: node.ref.version,
        newer_available: false,
      },
    ],
    ...changes,
  };
}

/** The nodes of version 1 of the function (the contract example: a Fonte, a Tabela de Decisão and two Calculations). */
export function functionNodes(): Node[] {
  return [
    {
      ...base,
      id: 'fator',
      type: 'source',
      name: 'Fator da categoria',
      mode: 'linear',
      dataset_id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e07',
      links: [{ variable: 'categoria', column_variable_id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c71' }],
      filters: [],
      order_by: [{ variable_id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c71', direction: 'asc' }],
      no_match: 'keep_null',
      multiple_rows: 'error',
      exists: null,
      outputs: [{ variable_id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c72', name: 'fator' }],
    },
    {
      ...base,
      id: 'td_multiplicador',
      type: 'decision_table',
      name: 'Multiplicador',
      hit_policy: 'first',
      rounding_mode: null,
      error_policy: null,
      conditions: [{ expression: 'valor_item' }],
      results: [{ name: 'multiplicador', type: 'decimal', scale: 2, default_value: null }],
      rules: [{ when: ['> 100'], then: ['1.10'] }],
    },
    {
      ...base,
      id: 'calc_pontos_base',
      type: 'calculation',
      name: 'Pontos base',
      expression: 'ARRED(valor_item * fator, 2)',
      output: { name: 'pontos_base', type: 'decimal', scale: 2 },
      rounding_mode: null,
      error_policy: null,
      default_value: null,
    },
    {
      ...base,
      id: 'calc_pontos',
      type: 'calculation',
      name: 'Pontos',
      expression: 'MÍN(ARRED(pontos_base * multiplicador, 2), teto_pontos_item)',
      output: { name: 'pontos', type: 'decimal', scale: 2 },
      rounding_mode: null,
      error_policy: null,
      default_value: null,
    },
  ];
}

/** A function definition (the wire shape of `WorkflowDefinition`) with `nodes` inside. */
export function functionDefinition(nodes: Node[]): WorkflowDefinition {
  return {
    schema_version: 7,
    kind: 'function',
    settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
    parameters: [],
    root: {
      batch_source: null,
      inputs: [{ name: 'categoria', cardinality: 'linear', type: 'text', scale: null }],
      nodes,
      output: { fields: [{ name: 'pontos', variable: 'pontos' }] },
    },
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

export interface FunctionApiOptions {
  /** The nodes of each version, by `workflow_id` and `number` (`1`, `2`…). A version that is not listed answers 404. */
  versions?: Readonly<Record<string, Readonly<Record<number, Node[]>>>>;
  /** The names of the functions, by `workflow_id`. */
  names?: Readonly<Record<string, string>>;
  /** Every read of a definition fails (500). */
  failDefinition?: boolean;
  /** Holds the answer of the definition until `release()` (the loading state). */
  hold?: { release: () => void; promise: Promise<void> } | null;
}

/** The URLs asked of the API, for the tests that count the reads. */
export const asked: string[] = [];

/**
 * The answers of the API for the function workflows: `GET /v1/workflows/{id}` (the name) and
 * `GET /v1/workflows/{id}/versions/{n}/definition` (the nodes of the version). Anything else falls through.
 */
export function functionApi({
  versions = { [FUNCTION_ID]: { 1: functionNodes() } },
  names = { [FUNCTION_ID]: 'pontuacao', [INNER_FUNCTION_ID]: 'bonus' },
  failDefinition = false,
  hold = null,
}: FunctionApiOptions = {}): (request: Request, url: URL) => Response | Promise<Response> | null {
  return (request, url) => {
    if (request.method !== 'GET') return null;
    const definition = /^\/v1\/workflows\/([^/]+)\/versions\/(\d+)\/definition$/.exec(url.pathname);
    if (definition) {
      asked.push(url.pathname);
      const answer = async () => {
        await hold?.promise;
        if (failDefinition) return json({ type: 'about:blank', title: 'Erro interno', status: 500, code: 'internal_error', detail: 'O serviço de versões está fora do ar.' }, 500);
        const nodes = versions[definition[1]!]?.[Number(definition[2])];
        if (!nodes) return json({ type: 'about:blank', title: 'Não encontrado', status: 404, code: 'not_found', detail: 'Esta versão não existe.' }, 404);
        return json({ number: Number(definition[2]), definition: functionDefinition(nodes) });
      };
      return answer() as unknown as Response;
    }
    const workflow = /^\/v1\/workflows\/([^/]+)$/.exec(url.pathname);
    if (workflow && names[workflow[1]!]) return json({ id: workflow[1], name: names[workflow[1]!], kind: 'function' });
    return null;
  };
}
