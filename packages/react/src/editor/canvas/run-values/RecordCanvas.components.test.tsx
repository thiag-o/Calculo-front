import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, type Schemas } from '../../../api';
import { FluxoRoot } from '../../../design-system';
import { FUNCTION_ID, INNER_FUNCTION_ID, componentDraft, functionApi, functionDefinition, functionNodes, instance } from '../../component-instance/node/node.test-support';
import { API } from '../canvas.test-support';
import type { FrozenComponents } from '../../unit-run';
import { RecordCanvas } from './RecordCanvas';
import { moduleQueryClient, session } from './run-values.test-support';

// E12-30: the canvas of the "Depurar" screen opens the component that failed and leaves the others closed, with the status.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const OTHER_ID = 'grp_outro';
const DRAFT = componentDraft();
// Both instances are open in the definition: the screen decides which one opens first.
const DEFINITION: Schemas['WorkflowDefinition'] = {
  ...DRAFT.definition,
  root: {
    ...DRAFT.definition.root,
    nodes: [
      instance({ collapsed: false }),
      instance({ id: OTHER_ID, name: 'Outra pontuação', collapsed: false, position: { x: 480, y: 600 }, ref: { workflow_id: INNER_FUNCTION_ID, version: 1 } }),
      ...DRAFT.definition.root.nodes.filter((node) => node.type !== 'component'),
    ],
  },
};

const COMPONENT_NODE = (id: string, status: Schemas['NodeRunStatus']): Schemas['TraceComponentNode'] => ({
  type: 'component',
  node_id: id,
  status,
  component: { workflow_id: FUNCTION_ID, workflow_name: 'Pontuação da campanha', version: 1 },
  inputs: {},
  inputs_truncated: {},
  outputs: status === 'ok' ? { pontos: '16.50' } : {},
  nodes: [],
});

function trace(failedIn: string | null): Schemas['UnitRunTrace'] {
  return {
    status: failedIn ? 'error' : 'ok',
    record_key: null,
    inputs: [],
    nodes: [COMPONENT_NODE('grp_pontuacao', failedIn === 'grp_pontuacao' ? 'error' : 'ok'), COMPONENT_NODE(OTHER_ID, failedIn === OTHER_ID ? 'error' : 'ok')],
    outputs: {},
    input_hash: 'sha256:00',
    output_hash: null,
    error: failedIn ? { node_id: failedIn, path: [failedIn, 'calc_pontos'], code: 'null_result', message: 'Resultado nulo.', values: {} } : null,
    warnings: [],
  };
}

function renderCanvas(failedIn: string | null, options: { traceOf?: Schemas['UnitRunTrace']; components?: FrozenComponents } = {}) {
  const api = functionApi({
    versions: { [FUNCTION_ID]: { 1: options.traceOf ? functionNodes() : [] }, [INNER_FUNCTION_ID]: { 1: [] } },
    names: { [FUNCTION_ID]: 'pontuacao', [INNER_FUNCTION_ID]: 'outra' },
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      if (url.pathname === '/v1/session') return Response.json(session());
      return (await api(request, url)) ?? new Response('rota não simulada', { status: 599 });
    }),
  );
  render(
    <FluxoRoot theme="light">
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={moduleQueryClient()}>
          <section className="fc-debug-canvas">
            <RecordCanvas workflowId={DRAFT.workflow_id} definition={DEFINITION} analysis={null} trace={options.traceOf ?? trace(failedIn)} components={options.components} symbols={[]} selectedNodeId={null} onSelectNode={() => undefined} />
          </section>
        </QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
}

const instanceBox = (name: RegExp) => screen.findByRole('group', { name });

describe('RecordCanvas: o componente que falhou', () => {
  it('abre o componente que falhou e deixa o outro recolhido', async () => {
    renderCanvas('grp_pontuacao');

    const failed = await instanceBox(/^Pontuação, Componente/);
    const other = await instanceBox(/^Outra pontuação, Componente/);
    expect(within(failed).getByRole('button', { name: 'Recolher' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(other).getByRole('button', { name: 'Expandir' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('o outro componente abre quando é ele que falha', async () => {
    renderCanvas(OTHER_ID);

    const failed = await instanceBox(/^Outra pontuação, Componente/);
    const other = await instanceBox(/^Pontuação, Componente/);
    expect(within(failed).getByRole('button', { name: 'Recolher' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(other).getByRole('button', { name: 'Expandir' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('num registro que não falhou, todos os componentes ficam recolhidos', async () => {
    renderCanvas(null);

    for (const name of [/^Pontuação, Componente/, /^Outra pontuação, Componente/]) {
      expect(within(await instanceBox(name)).getByRole('button', { name: 'Expandir' })).toHaveAttribute('aria-expanded', 'false');
    }
  });

  it('mostra, dentro do componente aberto, o status e os valores de cada bloco, e o status do que ficou recolhido', async () => {
    const base = trace('grp_pontuacao');
    const inside: Schemas['TraceComponentNode'] = {
      ...COMPONENT_NODE('grp_pontuacao', 'error'),
      nodes: [
        { type: 'decision_table', node_id: 'td_multiplicador', status: 'ok', values: { multiplicador: '1.10' }, matched_rule: 4, warnings: [], error: null },
        { type: 'calculation', node_id: 'calc_pontos', status: 'error', values: {}, matched_rule: null, warnings: [], error: { code: 'null_result', message: 'Resultado nulo.' } },
      ],
    };
    const frozen: FrozenComponents = {
      grp_pontuacao: { workflow_id: FUNCTION_ID, workflow_name: 'Pontuação da campanha', version: 1, definition: functionDefinition(functionNodes()), variable_types: { multiplicador: { type: 'decimal', scale: 2 } } },
    };
    renderCanvas('grp_pontuacao', { traceOf: { ...base, nodes: [inside, base.nodes[1]!] }, components: frozen });

    const failed = await instanceBox(/^Pontuação, Componente/);
    const table = (await within(failed).findByText('Multiplicador')).closest('li')!;
    expect(within(table).getByText('Regra 4')).toBeInTheDocument();
    expect(within(table).getByRole('list', { name: 'Valores de Multiplicador' })).toHaveTextContent('multiplicador1,10');
    const calc = within(failed).getByText('Pontos').closest('li')!;
    expect(within(calc).getByText('Resultado nulo.')).toBeInTheDocument();
    expect(failed.querySelector('.fc-component')).toHaveAttribute('data-run-status', 'error');
    const other = await instanceBox(/^Outra pontuação, Componente/);
    expect(other.querySelector('.fc-component')).toHaveAttribute('data-run-status', 'ok');
    expect(within(other).getByText('ok')).toBeInTheDocument();
  });
});
