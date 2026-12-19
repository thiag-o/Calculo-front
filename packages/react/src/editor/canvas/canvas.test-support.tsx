// Support for the canvas and layers tests (not a test and not shipped in the package): the layout React Flow needs in
// jsdom, a draft of the example with its analysis, and the providers the editor panels need.
import '@testing-library/jest-dom/vitest';
import { QueryClientProvider, notifyManager } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { ApiProvider, createQueryClient, type Schemas } from '../../api';
import { FluxoRoot } from '../../design-system';
import { DraftEditorProvider, useDraftEditor, type EditorItem, type EditorSelection, type WorkflowDefinition } from '../draft';

// TanStack Query notifies the screen through setTimeout(0); a microtask works with any clock.
notifyManager.setScheduler((callback) => queueMicrotask(callback));

// React Flow measures the nodes (offsetWidth/offsetHeight, ResizeObserver) before showing them and drawing the links;
// jsdom has no layout. Every element measures 200 × 80 and the observer reports right away.
class ImmediateResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    this.callback([{ target, contentRect: target.getBoundingClientRect() } as ResizeObserverEntry], this as unknown as ResizeObserver);
  }
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = ImmediateResizeObserver as unknown as typeof ResizeObserver;

class Matrix {
  m22: number;
  constructor(transform?: string) {
    const scale = transform?.match(/scale\(([\d.]+)\)/)?.[1];
    this.m22 = scale === undefined ? 1 : Number(scale);
  }
}
(globalThis as { DOMMatrixReadOnly?: unknown }).DOMMatrixReadOnly ??= Matrix;
Object.defineProperties(HTMLElement.prototype, {
  offsetWidth: { configurable: true, get: () => 200 },
  offsetHeight: { configurable: true, get: () => 80 },
});
const prototype = Element.prototype as Element & {
  hasPointerCapture?: (id: number) => boolean;
  setPointerCapture?: (id: number) => void;
  releasePointerCapture?: (id: number) => void;
  scrollIntoView?: () => void;
};
prototype.hasPointerCapture ??= () => false;
prototype.setPointerCapture ??= () => {};
prototype.releasePointerCapture ??= () => {};
prototype.scrollIntoView ??= () => {};
(SVGElement.prototype as SVGElement & { getBBox?: () => DOMRect }).getBBox ??= () => ({ x: 0, y: 0, width: 0, height: 0 }) as DOMRect;
// React Flow drags with d3-drag, which follows the pointer through `event.view` (the window, in a browser). The events
// of user-event and fireEvent come with `view` null in jsdom.
const view = Object.getOwnPropertyDescriptor(UIEvent.prototype, 'view');
Object.defineProperty(UIEvent.prototype, 'view', {
  configurable: true,
  get(this: UIEvent) {
    return (view?.get?.call(this) as Window | null | undefined) ?? document.defaultView;
  },
});

export const API = 'https://api.teste';
export const WORKFLOW_ID = '3c9d1e2f-7a8b-4c5d-9e0f-1a2b3c4d5e6f';
const BRUNO = { id: '8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Bruno Lima' };

/**
 * The "Pontuação" example: three inputs (one multiple, with a field), a Decision Table that reads `categoria`, a
 * Calculation that reads its `fator` and `valor_item`, another that adds up the list field, and the output `pontos`.
 */
export function exampleDefinition(): WorkflowDefinition {
  return {
    schema_version: 1,
    kind: 'batch',
    settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
    parameters: [],
    root: {
      batch_source: null,
      inputs: [
        { name: 'valor_item', cardinality: 'linear', type: 'decimal', scale: 2 },
        { name: 'categoria', cardinality: 'linear', type: 'text' },
        { name: 'compras', cardinality: 'multiple', fields: [{ name: 'valor_compra', type: 'decimal', scale: 2 }] },
      ],
      nodes: [
        {
          id: 'td_elegibilidade',
          type: 'decision_table',
          name: 'Elegibilidade',
          description: null,
          position: { x: 0, y: 0 },
          hit_policy: 'first',
          rounding_mode: null,
          error_policy: null,
          conditions: [{ expression: 'categoria' }],
          results: [{ name: 'fator', type: 'decimal', scale: 4, default_value: null }],
          rules: [{ when: ['"A"'], then: ['0.15'] }],
        },
        {
          id: 'calc_pontos',
          type: 'calculation',
          name: 'Pontos',
          description: null,
          position: { x: 240, y: 0 },
          expression: 'ARRED(valor_item * fator, 2)',
          output: { name: 'pontos', type: 'decimal', scale: 2 },
          rounding_mode: null,
          error_policy: null,
          default_value: null,
        },
        {
          id: 'calc_total',
          type: 'calculation',
          name: 'Total de compras',
          description: null,
          position: { x: 240, y: 160 },
          expression: 'SOMA(valor_compra[])',
          output: { name: 'total_compras', type: 'decimal', scale: 2 },
          rounding_mode: null,
          error_policy: null,
          default_value: null,
        },
      ],
      output: { fields: [{ name: 'pontos', variable: 'pontos' }] },
    },
  };
}

/** The symbols and dependencies the analysis gives to the example. */
export const EXAMPLE_SYMBOLS: Schemas['Symbol'][] = [
  { name: 'valor_item', type: 'decimal', scale: 2, cardinality: 'linear', list: null, origin: 'input', node_id: null, group_id: null, scope: null },
  { name: 'categoria', type: 'text', scale: null, cardinality: 'linear', list: null, origin: 'input', node_id: null, group_id: null, scope: null },
  { name: 'compras', type: null, scale: null, cardinality: 'multiple', list: null, origin: 'input', node_id: null, group_id: null, scope: null },
  { name: 'valor_compra', type: 'decimal', scale: 2, cardinality: 'multiple', list: 'compras', origin: 'input', node_id: null, group_id: null, scope: null },
  { name: 'fator', type: 'decimal', scale: 4, cardinality: 'linear', list: null, origin: 'decision_table', node_id: 'td_elegibilidade', group_id: null, scope: null },
  { name: 'pontos', type: 'decimal', scale: 2, cardinality: 'linear', list: null, origin: 'calculation', node_id: 'calc_pontos', group_id: null, scope: null },
  { name: 'total_compras', type: 'decimal', scale: 2, cardinality: 'linear', list: null, origin: 'calculation', node_id: 'calc_total', group_id: null, scope: null },
];

export const EXAMPLE_DEPENDENCIES: Schemas['Dependency'][] = [
  { node_id: 'td_elegibilidade', reads: ['categoria'] },
  { node_id: 'calc_pontos', reads: ['fator', 'valor_item'] },
  { node_id: 'calc_total', reads: ['valor_compra'] },
];

/** A problem of the "Pontos" formula (the contract example `AnalysisTypeMismatch`). */
export const TYPE_MISMATCH: Schemas['WorkflowProblem'] = {
  code: 'type_mismatch',
  message: 'Esperava um número, mas categoria é um texto.',
  path: 'root.nodes[1].expression',
  node_id: 'calc_pontos',
  start: 6,
  end: 15,
  suggestion: null,
};

export function exampleDraft(changes: Partial<Schemas['Draft']> = {}): Schemas['Draft'] {
  return {
    workflow_id: WORKFLOW_ID,
    revision: 3,
    definition: exampleDefinition(),
    problems: [],
    symbols: EXAMPLE_SYMBOLS,
    dependencies: EXAMPLE_DEPENDENCIES,
    order: ['td_elegibilidade', 'calc_pontos', 'calc_total'],
    components: [],
    groups: [],
    updated_at: '2026-11-18T14:05:00Z',
    updated_by: BRUNO,
    ...changes,
  };
}

/** The dataset of the Múltiplo of `multipleDraft` and its catalog variables. */
export const POINTS_DATASET = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e08';
export const POINTS_CATEGORY = '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c81';
export const POINTS_DATE = '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c82';
export const POINTS_CAMPAIGN = '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c83';
export const POINTS_VALUE = '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c84';

/** "Pontuações anteriores", a Fonte Múltiplo by `categoria` with the list `pontuacoes` and two fields. */
export function pointsHistory(): Extract<WorkflowDefinition['root']['nodes'][number], { type: 'source' }> {
  return {
    id: 'pontuacoes',
    type: 'source',
    name: 'Pontuações anteriores',
    description: null,
    position: { x: 0, y: 320 },
    mode: 'multiple',
    dataset_id: POINTS_DATASET,
    list_name: 'pontuacoes',
    links: [{ variable: 'categoria', column_variable_id: POINTS_CATEGORY }],
    filters: [],
    order_by: [{ variable_id: POINTS_DATE, direction: 'asc' }],
    no_items: 'empty_list',
    row_limit: 10_000,
    current_record: 'exclude',
    outputs: [
      { variable_id: POINTS_CAMPAIGN, name: 'campanha_id' },
      { variable_id: POINTS_VALUE, name: 'valor_ponto' },
    ],
  };
}

/**
 * The example with "Pontuações anteriores" (a Fonte Múltiplo) and two Calculations that read it: "Pontos já ganhos" adds
 * up a field of the list (`SOMA(valor_ponto[])`) and "Compras no histórico" counts the list (`CONTAR(pontuacoes[])`).
 */
export function multipleDraft(): Schemas['Draft'] {
  const base = exampleDraft();
  const calculation = (id: string, name: string, expression: string, output: string, y: number) => ({
    id,
    type: 'calculation' as const,
    name,
    description: null,
    position: { x: 480, y },
    expression,
    output: { name: output, type: 'decimal' as const, scale: 2 },
    rounding_mode: null,
    error_policy: null,
    default_value: null,
  });
  const field = (name: string, type: 'integer' | 'decimal', scale: number | null): Schemas['Symbol'] => ({
    name,
    type,
    scale,
    cardinality: 'multiple',
    list: 'pontuacoes',
    origin: 'source',
    node_id: 'pontuacoes',
    group_id: null,
    scope: null,
  });
  const linear = (name: string, node: string): Schemas['Symbol'] => ({
    name,
    type: 'decimal',
    scale: 2,
    cardinality: 'linear',
    list: null,
    origin: 'calculation',
    node_id: node,
    group_id: null,
    scope: null,
  });
  return {
    ...base,
    definition: {
      ...base.definition,
      root: {
        ...base.definition.root,
        nodes: [
          ...base.definition.root.nodes,
          pointsHistory(),
          calculation('calc_historico', 'Pontos já ganhos', 'SOMA(valor_ponto[])', 'pontos_historico', 320),
          calculation('calc_compras', 'Compras no histórico', 'CONTAR(pontuacoes[])', 'compras_historico', 480),
        ],
      },
    },
    symbols: [
      ...base.symbols,
      { name: 'pontuacoes', type: null, scale: null, cardinality: 'multiple', list: null, origin: 'source', node_id: 'pontuacoes', group_id: null, scope: null },
      field('campanha_id', 'integer', null),
      field('valor_ponto', 'decimal', 2),
      linear('pontos_historico', 'calc_historico'),
      linear('compras_historico', 'calc_compras'),
    ],
    dependencies: [
      ...base.dependencies,
      { node_id: 'pontuacoes', reads: ['categoria'] },
      { node_id: 'calc_historico', reads: ['valor_ponto'] },
      { node_id: 'calc_compras', reads: ['pontuacoes'] },
    ],
    order: [...base.order, 'pontuacoes', 'calc_historico', 'calc_compras'],
  };
}

/** The global state "Orçamento da campanha" (decimal, 2 places) of the contract (`StateDefinitionList`). */
export const BUDGET_STATE: Schemas['StateDefinition'] = {
  id: '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a01',
  name: 'Orçamento da campanha',
  description: null,
  value_type: 'decimal',
  scale: 2,
  key: [],
  initial_value: { kind: 'fixed', value: '1000.00' },
  workflow: { id: WORKFLOW_ID, name: 'Pontuação' },
  created_by: BRUNO,
  created_at: '2026-11-27T13:00:00Z',
  updated_at: '2026-11-27T13:00:00Z',
};

/** "Orçamento", an Estado block over `BUDGET_STATE`: the rule `estado - MÍN(pontos, estado)` and two outputs. */
export function budgetBlock(): Extract<WorkflowDefinition['root']['nodes'][number], { type: 'state' }> {
  return {
    id: 'orcamento',
    type: 'state',
    name: 'Orçamento',
    description: null,
    position: { x: 480, y: 0 },
    state_id: BUDGET_STATE.id,
    key: [],
    update: 'estado - MÍN(pontos, estado)',
    outputs: [
      { name: 'pontos_concedidos', type: 'decimal', scale: 2, expression: 'estado_antes - estado_depois' },
      { name: 'orcamento_restante', type: 'decimal', scale: 2, expression: 'estado_depois' },
    ],
    rounding_mode: null,
  };
}

/**
 * The example with "Orçamento" (an Estado block that reads `pontos`) and the Calculation "Pontos finais", which reads its
 * output `pontos_concedidos`. The analysis also gives the names of the value of the state (`state_value`).
 */
export function stateDraft(): Schemas['Draft'] {
  const base = exampleDraft();
  const symbol = (name: string, origin: Schemas['SymbolOrigin'], node: string, scope: Schemas['Symbol']['scope'] = null): Schemas['Symbol'] => ({
    name,
    type: 'decimal',
    scale: 2,
    cardinality: 'linear',
    list: null,
    origin,
    node_id: node,
    group_id: null,
    scope,
  });
  return {
    ...base,
    definition: {
      ...base.definition,
      root: {
        ...base.definition.root,
        nodes: [
          ...base.definition.root.nodes,
          budgetBlock(),
          {
            id: 'calc_final',
            type: 'calculation',
            name: 'Pontos finais',
            description: null,
            position: { x: 720, y: 0 },
            expression: 'pontos_concedidos',
            output: { name: 'pontos_finais', type: 'decimal', scale: 2 },
            rounding_mode: null,
            error_policy: null,
            default_value: null,
          },
        ],
      },
    },
    symbols: [
      ...base.symbols,
      symbol('pontos_concedidos', 'state', 'orcamento'),
      symbol('orcamento_restante', 'state', 'orcamento'),
      symbol('estado', 'state_value', 'orcamento', 'update'),
      symbol('estado_antes', 'state_value', 'orcamento', 'outputs'),
      symbol('estado_depois', 'state_value', 'orcamento', 'outputs'),
      symbol('pontos_finais', 'calculation', 'calc_final'),
    ],
    dependencies: [...base.dependencies, { node_id: 'orcamento', reads: ['pontos'] }, { node_id: 'calc_final', reads: ['pontos_concedidos'] }],
    order: [...base.order, 'orcamento', 'calc_final'],
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** The draft being edited, as the panels see it (read after each render). */
export interface Probe {
  definition: WorkflowDefinition;
  selection: EditorSelection;
  select: (item: EditorItem, field?: string | null) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
}

function ProbePanel({ probe }: { probe: Probe }) {
  const editor = useDraftEditor();
  probe.definition = editor.definition;
  probe.selection = editor.selection;
  probe.select = editor.select;
  probe.undo = editor.undo;
  probe.redo = editor.redo;
  probe.canUndo = editor.canUndo;
  return null;
}

export interface Rendered {
  user: UserEvent;
  probe: Probe;
  unmount: () => void;
  /** Renders again with the editor read-only (or not), as when the permission is lost while the screen is open. */
  setReadOnly: (readOnly: boolean) => void;
}

export interface RenderOptions {
  draft?: Schemas['Draft'];
  readOnly?: boolean;
  /** Every analysis of a change fails (500), as when the API is down. */
  failAnalysis?: boolean;
  /** Other routes the test answers (the catalog, for the Fonte dialog); `null` falls through to the draft's. */
  api?: (request: Request, url: URL) => Response | null;
}

/**
 * Renders the panels inside the draft context and an editor-like frame (`.fc-editor` with the Propriedades panel, which
 * has one field). The analysis answers with the draft's problems, symbols and dependencies; the save with the draft.
 */
export function renderWithDraft(panels: ReactNode, { draft = exampleDraft(), readOnly = false, failAnalysis = false, api }: RenderOptions = {}): Rendered {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      const answer = api?.(request, url);
      if (answer) return answer;
      const { pathname } = url;
      if (request.method === 'POST' && pathname.endsWith('/draft/analysis')) {
        if (failAnalysis) return json({ type: 'about:blank', title: 'Erro interno', status: 500, code: 'internal_error' }, 500);
        return json({ problems: draft.problems, symbols: draft.symbols, dependencies: draft.dependencies, order: draft.order, groups: draft.groups, components: draft.components });
      }
      if (request.method === 'PUT' && pathname.endsWith('/draft')) return json({ ...draft, revision: draft.revision + 1 });
      return new Response('rota não simulada', { status: 599 });
    }),
  );
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  const probe: Probe = {
    definition: draft.definition,
    selection: { item: { type: 'workflow' }, field: null },
    select: () => {},
    undo: () => {},
    redo: () => {},
    canUndo: false,
  };
  const user = userEvent.setup({ delay: null });
  const tree = (readOnly: boolean) => (
    <FluxoRoot theme="light">
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>
          <DraftEditorProvider draft={draft} readOnly={readOnly}>
            <ProbePanel probe={probe} />
            <section className="fc-editor" aria-label="Editor">
              {panels}
              <aside className="fc-editor-properties" aria-label="Propriedades">
                <label>
                  Nome do item
                  <input />
                </label>
              </aside>
            </section>
          </DraftEditorProvider>
        </QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>
  );
  const { unmount, rerender } = render(tree(readOnly));
  return { user, probe, unmount, setReadOnly: (value) => rerender(tree(value)) };
}

export function blockOf(definition: WorkflowDefinition, id: string) {
  return definition.root.nodes.find((node) => node.id === id);
}
