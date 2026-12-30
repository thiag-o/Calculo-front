import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, type Schemas } from '../../../api';
import { FluxoRoot } from '../../../design-system';
import { groupedDraft } from '../../groups/groups.test-support';
import { keepLastUnitRun, useLastUnitRun } from '../../unit-run/lastRun';
import { API } from '../canvas.test-support';
import { RecordCanvas } from './RecordCanvas';
import { moduleQueryClient, session } from './run-values.test-support';

// The canvas of the "Depurar" screen (E11-22): the frozen definition in read-only with the values of a stored record, the
// links of the analysis (or none without it), the block that failed selected (its group opened) and the selection told to
// the screen. The values of the last "Calcular" of the editor are left alone.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Trace = Schemas['UnitRunTrace'];

const DRAFT = groupedDraft(true);
const ANALYSIS: Schemas['Analysis'] = { problems: [], symbols: DRAFT.symbols, dependencies: DRAFT.dependencies, order: DRAFT.order, groups: DRAFT.groups, components: DRAFT.components, workflow_dependencies: DRAFT.workflow_dependencies };

/** The record that failed in Pontos, inside the group Pontuação (collapsed in the definition); Bônus did not run. */
const TRACE: Trace = {
  status: 'error',
  record_key: { nota_id: '10' },
  inputs: [
    { variable: 'valor_item', value: '1500.00', origin: null },
    { variable: 'categoria', value: 'A', origin: null },
  ],
  nodes: [
    {
      type: 'group',
      node_id: 'grp_pontuacao',
      status: 'error',
      inputs: { categoria: 'A', valor_item: '1500.00' },
      inputs_truncated: {},
      outputs: {},
      nodes: [
        { type: 'decision_table', node_id: 'td_elegibilidade', status: 'ok', values: { fator: '0.1500' }, matched_rule: 2, warnings: [], error: null },
        { type: 'calculation', node_id: 'calc_pontos', status: 'error', values: {}, matched_rule: null, warnings: [], error: { code: 'numeric_overflow', message: 'O resultado passou do limite.' } },
      ],
    },
    { type: 'calculation', node_id: 'calc_bonus', status: 'not_run', values: {}, matched_rule: null, warnings: [], error: null },
  ],
  outputs: {},
  input_hash: 'sha256:75165c8bcd4ca4',
  output_hash: null,
  error: { node_id: 'calc_pontos', path: null, code: 'numeric_overflow', message: 'O resultado passou do limite.', values: { fator: '0.1500', valor_item: '1500.00' } },
  warnings: [],
};

function node(name: string | RegExp): HTMLElement {
  return screen.getByRole('group', { name });
}

function links(): Element[] {
  return [...document.querySelectorAll('.react-flow__edge')];
}

/** The canvas with the selection kept by the screen, as the "Depurar" screen does. */
function Screen({ analysis, onSelect, onOpen }: { analysis: Schemas['Analysis'] | null; onSelect: (id: string | null) => void; onOpen: () => void }) {
  const [selected, setSelected] = useState<string | null>('calc_pontos');
  return (
    <>
      <p data-testid="selected">{selected ?? 'nenhum'}</p>
      <RecordCanvas
        workflowId={DRAFT.workflow_id}
        definition={DRAFT.definition}
        analysis={analysis}
        trace={TRACE}
        symbols={[]}
        selectedNodeId={selected}
        onSelectNode={(id) => {
          setSelected(id);
          onSelect(id);
        }}
        onOpenNode={onOpen}
      />
    </>
  );
}

function renderCanvas(analysis: Schemas['Analysis'] | null = ANALYSIS, queryClient: QueryClient = moduleQueryClient()) {
  const fetch = vi.fn(async (request: Request) =>
    new URL(request.url).pathname === '/v1/session' ? Response.json(session()) : new Response('rota não simulada', { status: 599 }),
  );
  vi.stubGlobal('fetch', fetch);
  const onSelect = vi.fn();
  const onOpen = vi.fn();
  const tree = (next: Schemas['Analysis'] | null) => (
    <FluxoRoot theme="light">
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>
          <section className="fc-debug-canvas">
            <Screen analysis={next} onSelect={onSelect} onOpen={onOpen} />
          </section>
        </QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>
  );
  const view = render(tree(analysis));
  return { onSelect, onOpen, fetch, queryClient, rerenderWith: (next: Schemas['Analysis'] | null) => view.rerender(tree(next)) };
}

describe('RecordCanvas: o canvas da depuração', () => {
  it('mostra os valores do registro em cada bloco, com o bloco que falhou selecionado e o grupo dele aberto', async () => {
    renderCanvas();

    const points = await screen.findByRole('group', { name: 'Pontos, Cálculo, erro neste registro' });
    expect(points).toHaveAttribute('aria-current', 'true');
    expect(within(points).getByText('O resultado passou do limite.')).toBeInTheDocument();
    expect(within(node('Elegibilidade, Tabela de Decisão, ok neste registro')).getByText('Regra 2')).toBeInTheDocument();
    expect(within(node('Elegibilidade, Tabela de Decisão, ok neste registro')).getByRole('list', { name: 'Valores de Elegibilidade' })).toHaveTextContent('fator0,1500');
    expect(node('Bônus, Cálculo, não rodado neste registro').querySelector('.fc-canvas-block')).toHaveAttribute('data-run-status', 'not_run');
  });

  it('o nome de cada bloco e grupo diz o status "neste registro", e nunca "no último cálculo"', async () => {
    renderCanvas();

    await screen.findByRole('group', { name: 'Pontos, Cálculo, erro neste registro' });
    expect(node('Elegibilidade, Tabela de Decisão, ok neste registro')).toBeInTheDocument();
    expect(node('Bônus, Cálculo, não rodado neste registro')).toBeInTheDocument();
    expect(node(/^Pontuação, Grupo/)).toHaveAccessibleName(/, erro neste registro$/);
    expect(screen.queryByRole('group', { name: /no último cálculo/ })).not.toBeInTheDocument();
  });

  it('só leitura: sem barra de ferramentas, e a faixa diz que os valores são do registro, sem Limpar', async () => {
    const { fetch } = renderCanvas();
    await screen.findByRole('group', { name: /^Pontos, Cálculo/ });

    const banner = screen.getByRole('region', { name: 'Valores do registro' });
    expect(banner).toHaveTextContent('Os valores são deste registro');
    expect(within(banner).getByText('Registro erro')).toBeInTheDocument();
    expect(within(banner).queryByRole('button', { name: 'Limpar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cálculo' })).not.toBeInTheDocument();
    // Nothing is saved nor analyzed by the canvas (only the session may be read).
    const asked = fetch.mock.calls.map(([request]) => `${(request as Request).method} ${new URL((request as Request).url).pathname}`);
    expect(asked.filter((call) => call !== 'GET /v1/session')).toEqual([]);
  });

  it('com a análise, desenha as ligações; sem ela, os blocos aparecem sem ligações', async () => {
    renderCanvas();
    await screen.findByRole('group', { name: /^Pontos, Cálculo/ });
    await waitFor(() => expect(links().length).toBeGreaterThan(0));

    cleanup();
    renderCanvas(null);
    await screen.findByRole('group', { name: /^Pontos, Cálculo/ });
    expect(links()).toHaveLength(0);
    expect(node(/^Bônus, Cálculo/)).toBeInTheDocument();
  });

  it('a análise que chega depois não remonta o canvas: os mesmos blocos, o foco e a seleção ficam, e as ligações aparecem', async () => {
    const { rerenderWith } = renderCanvas(null);
    const bonus = node(/^Bônus, Cálculo/);
    bonus.focus();
    expect(links()).toHaveLength(0);
    const points = node(/^Pontos, Cálculo/);

    rerenderWith(ANALYSIS);

    await waitFor(() => expect(links().length).toBeGreaterThan(0));
    expect(node(/^Bônus, Cálculo/)).toBe(bonus);
    expect(node(/^Pontos, Cálculo/)).toBe(points);
    expect(bonus).toHaveFocus();
    expect(points).toHaveAttribute('aria-current', 'true');
  });

  it('a análise que sai (uma nova leitura sem ela) também não remonta o canvas', async () => {
    const { rerenderWith } = renderCanvas();
    await waitFor(() => expect(links().length).toBeGreaterThan(0));
    const points = node(/^Pontos, Cálculo/);

    rerenderWith(null);

    await waitFor(() => expect(links()).toHaveLength(0));
    expect(node(/^Pontos, Cálculo/)).toBe(points);
  });

  it('um clique noutro bloco troca a seleção e avisa a tela', async () => {
    const { onSelect } = renderCanvas();
    await screen.findByRole('group', { name: /^Pontos, Cálculo/ });

    fireEvent.click(node(/^Bônus, Cálculo/));

    expect(onSelect).toHaveBeenLastCalledWith('calc_bonus');
    expect(screen.getByTestId('selected')).toHaveTextContent('calc_bonus');
    await waitFor(() => expect(node(/^Bônus, Cálculo/)).toHaveAttribute('aria-current', 'true'));
    expect(node(/^Pontos, Cálculo/)).not.toHaveAttribute('aria-current');
  });

  it('pelo teclado: Enter num bloco seleciona e abre o painel; Esc tira a seleção', async () => {
    const { onSelect, onOpen } = renderCanvas();
    await screen.findByRole('group', { name: /^Pontos, Cálculo/ });

    const bonus = node(/^Bônus, Cálculo/);
    bonus.focus();
    fireEvent.keyDown(bonus, { key: 'Enter' });
    expect(onSelect).toHaveBeenLastCalledWith('calc_bonus');
    await waitFor(() => expect(onOpen).toHaveBeenCalled());

    fireEvent.keyDown(bonus, { key: 'Escape' });
    await waitFor(() => expect(onSelect).toHaveBeenLastCalledWith(null));

    expect(screen.getByTestId('selected')).toHaveTextContent('nenhum');
  });

  it('não esquece o último cálculo do editor do mesmo workflow', async () => {
    const queryClient = moduleQueryClient();
    keepLastUnitRun(queryClient, DRAFT.workflow_id, { revision: DRAFT.revision, definition: DRAFT.definition, symbols: DRAFT.symbols, trace: TRACE });
    renderCanvas(ANALYSIS, queryClient);
    await screen.findByRole('group', { name: /^Pontos, Cálculo/ });

    const wrapper = ({ children }: { children: ReactNode }) => (
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiProvider>
    );
    expect(renderHook(() => useLastUnitRun(DRAFT.workflow_id), { wrapper }).result.current.lastRun).not.toBeNull();
  });
});
