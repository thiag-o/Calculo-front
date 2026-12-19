// Support for the tests of the properties and of Inserir componente (not a test and not shipped in the package): the "Pontuação"
// component of the contract example (5 inputs, 2 outputs, versions 1 and 2), the answers of the API for the list of components,
// the interface and the versions, and a batch draft that has the 5 variables the inputs are linked to by name.
import type { Schemas } from '../../../api';
import type { WorkflowDefinition } from '../../draft';
import { FUNCTION_ID, INSTANCE_ID, componentDraft, functionApi, instance, type FunctionApiOptions } from '../node/node.test-support';

export { FUNCTION_ID, INSTANCE_ID, componentDraft, instance };

export type Interface = Schemas['ComponentInterface'];
type Input = Schemas['ComponentInterfaceInput'];

const linear = (name: string, type: Input['type'], scale: number | null, feedsSource = false): Input => ({
  name,
  type,
  scale,
  cardinality: 'linear',
  fields: [],
  feeds_source: feedsSource,
});

/** The interface of the contract example: five inputs and two outputs. */
export function pontuacaoInterface(version = 1, changes: Partial<Interface> = {}): Interface {
  return {
    workflow_id: FUNCTION_ID,
    version,
    inputs: [
      linear('categoria', 'text', null, true),
      linear('valor_item', 'decimal', 2),
      linear('quantidade', 'integer', null),
      linear('uf', 'text', null),
      linear('teto_pontos_item', 'decimal', 2),
    ],
    outputs: [
      { name: 'elegivel', type: 'boolean', scale: null },
      { name: 'pontos', type: 'decimal', scale: 2 },
    ],
    ...changes,
  };
}

/** "Pontuação" in the list of components: the published version 1, 5 inputs and 2 outputs. */
export function pontuacaoSummary(changes: Partial<Schemas['ComponentSummary']> = {}): Schemas['ComponentSummary'] {
  return {
    workflow_id: FUNCTION_ID,
    name: 'pontuacao',
    objective: 'Calcula os pontos de um item de nota fiscal.',
    published_version: { number: 1, message: 'Primeira versão', published_at: '2026-12-09T12:00:00Z' },
    inputs_count: 5,
    outputs_count: 2,
    ...changes,
  };
}

/** The versions of the function an instance can be pinned to, newest first. */
export function pinnableVersions(): {
  number: number;
  status: 'published' | 'superseded';
  message: string;
  published_at: string;
  published_by: { id: string; name: string };
}[] {
  const ana = { id: '5f0c2a8e-4b1d-4c3e-9a77-1d2e3f4a5b6c', name: 'Ana Souza' };
  return [
    { number: 2, status: 'published', message: 'Teto por categoria', published_at: '2026-12-09T12:00:00Z', published_by: ana },
    { number: 1, status: 'superseded', message: 'Primeira versão', published_at: '2026-12-01T12:00:00Z', published_by: ana },
  ];
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function problem(status: number, code: string, detail: string): Response {
  return json({ type: 'about:blank', title: 'Erro', status, code, detail }, status);
}

export interface InstanceApiOptions extends FunctionApiOptions {
  /** The components of the list; `[]` is the empty state. Filtered by `name` the way the API does (a piece of the name). */
  components?: Schemas['ComponentSummary'][];
  /** The interface of each `workflow_id` and version (`1`, `2`…); a version that is not listed answers `404 version_not_found`. */
  interfaces?: Readonly<Record<string, Readonly<Record<number, Interface>>>>;
  pinnable?: ReturnType<typeof pinnableVersions>;
  /** Every read of the list of components fails (500). */
  failList?: boolean;
  /** Every read of an interface fails (500). */
  failInterface?: boolean;
  /** Every read of the versions fails (500). */
  failVersions?: boolean;
  /** Holds the list of components until `release()` (the loading state). */
  holdList?: Promise<void>;
  /** Holds the interface until it is released. */
  holdInterface?: Promise<void>;
  /** Holds the list of versions until it is released (the notice of a new version while the list loads). */
  holdVersions?: Promise<void>;
}

/** The URLs the API was asked for, with the query. */
export const requested: string[] = [];

/**
 * The answers of the API for the instance: `GET /v1/components`, `…/versions/{n}/interface` and `…/versions` (with `status`),
 * and, for the name of the function and its definition, the ones of `functionApi`.
 */
export function instanceApi({
  components = [pontuacaoSummary()],
  interfaces = { [FUNCTION_ID]: { 1: pontuacaoInterface(1), 2: pontuacaoInterface(2) } },
  pinnable = pinnableVersions(),
  failList = false,
  failInterface = false,
  failVersions = false,
  holdList,
  holdInterface,
  holdVersions,
  ...function_
}: InstanceApiOptions = {}): (request: Request, url: URL) => Response | Promise<Response> | null {
  const others = functionApi(function_);
  return (request, url) => {
    if (request.method !== 'GET') return null;
    if (url.pathname === '/v1/components') {
      requested.push(`${url.pathname}${url.search}`);
      return (async () => {
        await holdList;
        if (failList) return problem(500, 'internal_error', 'O serviço de componentes está fora do ar.');
        const name = url.searchParams.get('name')?.toLowerCase();
        const items = components.filter((component) => !name || component.name.toLowerCase().includes(name));
        return json({ items, next_cursor: null });
      })() as unknown as Response;
    }
    const spec = /^\/v1\/workflows\/([^/]+)\/versions\/(\d+)\/interface$/.exec(url.pathname);
    if (spec) {
      requested.push(`${url.pathname}${url.search}`);
      return (async () => {
        await holdInterface;
        if (failInterface) return problem(500, 'internal_error', 'O serviço de versões está fora do ar.');
        const found = interfaces[spec[1]!]?.[Number(spec[2])];
        return found ? json(found) : problem(404, 'version_not_found', 'Esta versão não existe.');
      })() as unknown as Response;
    }
    if (/^\/v1\/workflows\/[^/]+\/versions$/.test(url.pathname)) {
      requested.push(`${url.pathname}${url.search}`);
      return (async () => {
        await holdVersions;
        if (failVersions) return problem(500, 'internal_error', 'O serviço de versões está fora do ar.');
        return json({ items: pinnable, next_cursor: null });
      })() as unknown as Response;
    }
    return others(request, url);
  };
}

/** A batch draft with the five variables the inputs of "Pontuação" are linked to by name, and no node. */
export function plainDraft(changes: Partial<Schemas['Draft']> = {}): Schemas['Draft'] {
  const base = componentDraft();
  return {
    ...base,
    definition: { ...base.definition, root: { ...base.definition.root, nodes: [], output: { fields: [] } } },
    symbols: base.symbols.filter((symbol) => symbol.origin === 'input'),
    dependencies: [],
    order: [],
    components: [],
    ...changes,
  };
}

/** The definition of a draft with its first node replaced (to change the instance of `componentDraft`). */
export function withParameters(draft: Schemas['Draft'], parameters: WorkflowDefinition['parameters']): Schemas['Draft'] {
  return { ...draft, definition: { ...draft.definition, parameters } };
}
