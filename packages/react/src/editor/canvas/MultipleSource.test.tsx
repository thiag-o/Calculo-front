import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { keepLastUnitRun } from '../unit-run/lastRun';
import { POINTS_DATASET, blockOf, multipleDraft, pointsHistory, renderWithDraft } from './canvas.test-support';
import { readersOf } from './graph';
import { blockKindLabel } from './messages';
import { moduleQueryClient, renderEditor, simulateApi } from './run-values/run-values.test-support';
import { WorkflowCanvas } from './WorkflowCanvas';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function node(name: string | RegExp): HTMLElement {
  return screen.getByRole('group', { name });
}

function ports(block: HTMLElement, list: 'Lê' | 'Liga por' | 'Produz'): string[] {
  return within(within(block).getByRole('list', { name: list }))
    .getAllByRole('listitem')
    .map((item) => item.textContent ?? '');
}

function links(): string[] {
  return [...document.querySelectorAll('.react-flow__edge')].map((link) => link.getAttribute('aria-label') ?? '');
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

describe('bloco Fonte Múltiplo no canvas', () => {
  it('tem o quadrado cat-multi, o tipo "Fonte Múltiplo" e as portas da lista e dos campos com []', async () => {
    renderWithDraft(<WorkflowCanvas />, { draft: multipleDraft() });
    const block = await screen.findByRole('group', { name: 'Pontuações anteriores, Fonte Múltiplo' });

    expect(block.querySelector('.fc-canvas-block-head .fc-canvas-category')).toHaveAttribute('data-kind', 'multiple');
    expect(within(block).getByText('Fonte Múltiplo')).toHaveClass('fc-canvas-block-kind');
    expect(ports(block, 'Liga por')).toEqual(['categoriatext']);
    expect(ports(block, 'Produz')).toEqual(['pontuacoes[]lista', 'campanha_id[]integer', 'valor_ponto[]decimal(2)']);
    // Who reads the list or one of its fields shows it with [] too.
    expect(ports(node('Pontos já ganhos, Cálculo'), 'Lê')).toEqual(['valor_ponto[]decimal(2)']);
    expect(ports(node('Compras no histórico, Cálculo'), 'Lê')).toEqual(['pontuacoes[]lista']);
    expect(blockKindLabel(pointsHistory())).toBe('Fonte Múltiplo');
    // The other Fontes keep their type.
    expect(blockKindLabel({ ...pointsHistory(), mode: 'filter', exists: true, links: [], filters: [] })).toBe('Fonte Filtro');
  });

  it('as ligações saem da lista e dos campos pela referência da análise (dependencies e symbols)', async () => {
    renderWithDraft(<WorkflowCanvas />, { draft: multipleDraft() });
    await screen.findByRole('group', { name: 'Pontuações anteriores, Fonte Múltiplo' });
    await waitFor(() => expect(links()).toContain('pontuacoes, de Pontuações anteriores para Compras no histórico'));
    expect(links()).toContain('valor_ponto, de Pontuações anteriores para Pontos já ganhos');
    expect(links()).toContain('categoria, de Entradas para Pontuações anteriores');
    // The field nobody reads draws no link.
    expect(links().some((link) => link.startsWith('campanha_id'))).toBe(false);
  });

  it('antes de a análise ver o bloco, as portas já mostram a lista e os campos com []', async () => {
    const draft = multipleDraft();
    renderWithDraft(<WorkflowCanvas />, {
      draft: { ...draft, symbols: draft.symbols.filter((symbol) => symbol.node_id !== 'pontuacoes') },
    });
    const block = await screen.findByRole('group', { name: 'Pontuações anteriores, Fonte Múltiplo' });
    expect(ports(block, 'Produz')).toEqual(['pontuacoes[]lista', 'campanha_id[]', 'valor_ponto[]']);
  });

  it('o Delete conta quem lê a lista e quem lê um campo dela', async () => {
    const { user } = renderWithDraft(<WorkflowCanvas />, { draft: multipleDraft() });
    node('Pontuações anteriores, Fonte Múltiplo').focus();
    await user.keyboard('{Delete}');
    const dialog = await screen.findByRole('dialog', { name: 'Remover bloco' });
    await waitFor(() =>
      expect(dialog).toHaveAccessibleDescription(
        'Pontuações anteriores sai do rascunho. 2 blocos usam a saída dele e passam a mostrar problema. Ctrl Z desfaz.',
      ),
    );
  });

  it('a contagem do Delete vem da definição, mesmo quando os symbols ainda não trazem o bloco', () => {
    const draft = multipleDraft();
    expect(readersOf('pontuacoes', draft.definition, [], draft.dependencies)).toBe(2);
    // Renamed list: the reader of the old name no longer counts.
    const renamed = {
      ...draft.definition,
      root: {
        ...draft.definition.root,
        nodes: draft.definition.root.nodes.map((candidate) => (candidate.id === 'pontuacoes' ? { ...pointsHistory(), list_name: 'historico' } : candidate)),
      },
    };
    expect(readersOf('pontuacoes', renamed, [], draft.dependencies)).toBe(1);
  });

  it('a barra de ferramentas inclui um Múltiplo: "Fonte Múltiplo" abre o diálogo já no modo Múltiplo', async () => {
    const variables: Schemas['Variable'][] = [
      { id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c81', dataset_id: POINTS_DATASET, column: 'CATEGORIA', name: 'categoria', type: 'text', scale: null },
      { id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c82', dataset_id: POINTS_DATASET, column: 'DATA', name: 'data_pontuacao', type: 'date', scale: null },
      { id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c84', dataset_id: POINTS_DATASET, column: 'VALOR', name: 'valor_ponto', type: 'decimal', scale: 2 },
    ];
    const dataset: Schemas['Dataset'] = {
      id: POINTS_DATASET,
      name: 'Pontuações',
      type: 'table',
      connection_id: 'c0a1b2c3-d4e5-4f60-8a7b-9c0d1e2f3a4b',
      schema_name: 'public',
      object_name: 'pontuacoes',
      sql: null,
      excel_file_id: null,
      sheet: null,
      columns: [],
      columns_refreshed_at: '2026-11-18T10:00:00Z',
    };
    const { user, probe } = renderWithDraft(<WorkflowCanvas />, {
      api: (request, url) => {
        if (request.method !== 'GET') return null;
        if (url.pathname === '/v1/datasets') return json({ items: [dataset] });
        if (url.pathname === `/v1/datasets/${POINTS_DATASET}/variables`) return json({ items: variables });
        return null;
      },
    });
    await screen.findByRole('group', { name: /^Pontos/ });
    const toolbar = screen.getByRole('toolbar', { name: 'Incluir bloco' });
    expect(within(toolbar).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Cálculo',
      'Tabela de Decisão',
      'Fonte',
      'Fonte Múltiplo',
      'Estado',
    ]);
    const tool = within(toolbar).getByRole('button', { name: 'Fonte Múltiplo' });
    expect(tool.querySelector('.fc-canvas-category')).toHaveAttribute('data-kind', 'multiple');
    await user.click(tool);

    const dialog = await screen.findByRole('dialog', { name: 'Incluir bloco Fonte' });
    expect(within(dialog).getByRole('radio', { name: 'Múltiplo' })).toHaveAttribute('aria-checked', 'true');
    await user.click(await within(dialog).findByRole('button', { name: /Pontuações/ }));
    await within(dialog).findByText('Pontuações · 3 variáveis');
    await user.click(within(dialog).getByRole('combobox', { name: 'Variável do workflow' }));
    await user.click(await screen.findByRole('option', { name: /^categoria/ }));
    await user.click(within(dialog).getByRole('combobox', { name: 'Variável' }));
    await user.click(await screen.findByRole('option', { name: /^data_pontuacao/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Incluir Fonte' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(blockOf(probe.definition, 'src_1')).toMatchObject({ type: 'source', mode: 'multiple', list_name: 'src_1', dataset_id: POINTS_DATASET });
    expect(probe.selection.item).toEqual({ type: 'node', id: 'src_1' });
    const block = await screen.findByRole('group', { name: 'Fonte 1, Fonte Múltiplo' });
    expect(ports(block, 'Produz')[0]).toBe('src_1[]lista');
  });

  it('o botão Fonte continua abrindo o diálogo no modo Linear', async () => {
    const { user } = renderWithDraft(<WorkflowCanvas />, {
      api: (request, url) => (url.pathname === '/v1/datasets' ? json({ items: [] }) : null),
    });
    await screen.findByRole('group', { name: /^Pontos/ });
    await user.click(screen.getByRole('button', { name: 'Fonte' }));
    const dialog = await screen.findByRole('dialog', { name: 'Incluir bloco Fonte' });
    expect(within(dialog).getByRole('radio', { name: 'Linear' })).toHaveAttribute('aria-checked', 'true');
  });
});

describe('Fonte Múltiplo depois de um Calcular', () => {
  const draft = multipleDraft();

  function trace(items: number | null): Schemas['UnitRunTrace'] {
    const formula = (node_id: string, values: Record<string, string>): Schemas['TraceFormulaNode'] => ({
      type: 'calculation',
      node_id,
      status: 'ok',
      values,
      matched_rule: null,
      warnings: [],
      error: null,
    });
    return {
      status: 'ok',
      record_key: null,
      inputs: [],
      nodes: [
        formula('calc_pontos', { pontos: '225.00' }),
        {
          type: 'source',
          node_id: 'pontuacoes',
          status: 'ok',
          values: {},
          rows_found: items ?? 0,
          mode: 'multiple',
          items_count: items,
          items_hash: 'sha256:2b6f0cc904d137be2e1730235f5664094b831186',
          items_truncated: false,
          items: [
            { campanha_id: '1', valor_ponto: '200.00' },
            { campanha_id: '2', valor_ponto: '100.00' },
          ],
          warnings: [],
          error: null,
        },
        formula('calc_historico', { pontos_historico: '300.00' }),
      ],
      outputs: { pontos: '225.00' },
      input_hash: 'sha256:75165c8bcd4ca4b534982d17cc7dd60932f8b98416eda295284fc4c82bc6e14f',
      output_hash: null,
      error: null,
      warnings: [],
    };
  }

  async function renderWithRun(run: Schemas['UnitRunTrace']) {
    simulateApi(draft);
    const queryClient = moduleQueryClient();
    const rendered = renderEditor(draft, queryClient);
    await screen.findByRole('group', { name: /^Pontuações anteriores, Fonte Múltiplo/ });
    act(() => keepLastUnitRun(queryClient, draft.workflow_id, { revision: draft.revision, definition: rendered.probe.definition, symbols: draft.symbols, trace: run }));
    return rendered;
  }

  it('o bloco mostra "2 itens" no lugar dos valores, e a próxima edição tira', async () => {
    const { user } = await renderWithRun(trace(2));
    const block = node('Pontuações anteriores, Fonte Múltiplo, ok no último cálculo');
    expect(within(block).getByText('2 itens')).toBeInTheDocument();
    expect(within(block).queryByRole('list', { name: 'Valores de Pontuações anteriores' })).not.toBeInTheDocument();
    expect(within(block).queryByText(/linha/)).not.toBeInTheDocument();
    expect(within(node(/^Pontos já ganhos/)).getByRole('list', { name: 'Valores de Pontos já ganhos' })).toHaveTextContent('pontos_historico300,00');

    node(/^Pontuações anteriores/).focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(screen.queryByText('2 itens')).not.toBeInTheDocument());
    expect(node('Pontuações anteriores, Fonte Múltiplo')).toBeInTheDocument();
  });

  it('um item no singular, e nenhum item', async () => {
    await renderWithRun(trace(1));
    expect(within(node(/^Pontuações anteriores/)).getByText('1 item')).toBeInTheDocument();
    cleanup();
    vi.unstubAllGlobals();
    await renderWithRun(trace(0));
    expect(within(node(/^Pontuações anteriores/)).getByText('Nenhum item')).toBeInTheDocument();
  });
});
