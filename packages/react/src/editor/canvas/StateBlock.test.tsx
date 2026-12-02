import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { PropertiesPanel } from '../properties';
import { keepLastUnitRun } from '../unit-run/lastRun';
import { BUDGET_STATE, WORKFLOW_ID, blockOf, budgetBlock, renderWithDraft, stateDraft } from './canvas.test-support';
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

function ports(block: HTMLElement, list: 'Lê' | 'Produz'): string[] {
  return within(within(block).getByRole('list', { name: list }))
    .getAllByRole('listitem')
    .map((item) => item.textContent ?? '');
}

function links(): string[] {
  return [...document.querySelectorAll('.react-flow__edge')].map((link) => link.getAttribute('aria-label') ?? '');
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('bloco de Estado no canvas', () => {
  it('tem o quadrado cat-state, o tipo "Estado", o nome acessível e as portas das saídas', async () => {
    renderWithDraft(<WorkflowCanvas />, { draft: stateDraft() });
    const block = await screen.findByRole('group', { name: 'Orçamento, Estado' });

    expect(block.querySelector('.fc-canvas-block-head .fc-canvas-category')).toHaveAttribute('data-kind', 'state');
    expect(within(block).getByText('Estado')).toHaveClass('fc-canvas-block-kind');
    expect(ports(block, 'Lê')).toEqual(['pontosdecimal(2)']);
    expect(ports(block, 'Produz')).toEqual(['pontos_concedidosdecimal(2)', 'orcamento_restantedecimal(2)']);
    // The names of the value of the state are not ports.
    expect(within(block).queryByText('estado_depois')).not.toBeInTheDocument();
    expect(blockKindLabel(budgetBlock())).toBe('Estado');
  });

  it('o quadrado do Estado usa a cor da categoria (--fc-cat-state)', () => {
    // The tests run from packages/react.
    const canvasCss = readFileSync(resolve(process.cwd(), 'src/editor/canvas/canvas.css'), 'utf8');
    expect(canvasCss.replace(/\s+/g, ' ')).toContain(".fc-canvas-category[data-kind='state'] { background-color: var(--fc-cat-state); }");
  });

  it('as ligações entram e saem do bloco pela referência da análise', async () => {
    renderWithDraft(<WorkflowCanvas />, { draft: stateDraft() });
    await screen.findByRole('group', { name: 'Orçamento, Estado' });
    await waitFor(() => expect(links()).toContain('pontos, de Pontos para Orçamento'));
    expect(links()).toContain('pontos_concedidos, de Orçamento para Pontos finais');
  });

  it('o Delete conta quem lê uma saída do bloco', async () => {
    const { user } = renderWithDraft(<WorkflowCanvas />, { draft: stateDraft() });
    (await screen.findByRole('group', { name: 'Orçamento, Estado' })).focus();
    await user.keyboard('{Delete}');
    const dialog = await screen.findByRole('dialog', { name: 'Remover bloco' });
    await waitFor(() =>
      expect(dialog).toHaveAccessibleDescription('Orçamento sai do rascunho. 1 bloco usa a saída dele e passa a mostrar problema. Ctrl Z desfaz.'),
    );
  });

  it('a contagem do Delete vem das saídas na definição, e não dos nomes do valor do estado', () => {
    const draft = stateDraft();
    // Without the symbols (an analysis on the way), the outputs of the definition still count.
    expect(readersOf('orcamento', draft.definition, [], draft.dependencies)).toBe(1);
    // `estado` outside the block is a common variable: whoever reads it does not read the block.
    const dependencies = [...draft.dependencies, { node_id: 'calc_total', reads: ['estado', 'valor_compra'] }];
    expect(readersOf('orcamento', draft.definition, draft.symbols, dependencies)).toBe(1);
  });

  it('o nome de uma saída do bloco repetido num Cálculo mostra o aviso de nome repetido', async () => {
    const draft = stateDraft();
    const nodes = draft.definition.root.nodes.map((candidate) =>
      candidate.id === 'calc_final' && candidate.type === 'calculation' ? { ...candidate, output: { ...candidate.output, name: 'orcamento_restante' } } : candidate,
    );
    const { probe } = renderWithDraft(<PropertiesPanel />, { draft: { ...draft, definition: { ...draft.definition, root: { ...draft.definition.root, nodes } } } });
    act(() => probe.select({ type: 'node', id: 'calc_final' }));
    const name = await screen.findByRole('textbox', { name: 'Nome da variável (Pontos finais)' });
    expect(name).toHaveValue('orcamento_restante');
    expect(name).toHaveAccessibleDescription(expect.stringContaining('Já existe uma variável com este nome. Escolha outro.'));
  });
});

describe('Estado na barra de ferramentas', () => {
  it('"Estado" abre o diálogo do bloco novo e inclui o bloco no grupo raiz, selecionado', async () => {
    const { user, probe } = renderWithDraft(<WorkflowCanvas />, {
      api: (request, url) => (request.method === 'GET' && url.pathname === `/v1/workflows/${WORKFLOW_ID}/states` ? json({ items: [BUDGET_STATE] }) : null),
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
    const tool = within(toolbar).getByRole('button', { name: 'Estado' });
    expect(tool.querySelector('.fc-canvas-category')).toHaveAttribute('data-kind', 'state');
    await user.click(tool);

    const dialog = await screen.findByRole('dialog', { name: 'Novo bloco de Estado' });
    await user.click(await within(dialog).findByRole('combobox', { name: 'Estado' }));
    await user.click(await screen.findByRole('option', { name: 'Orçamento da campanha · Global' }));
    await user.click(within(dialog).getByRole('button', { name: 'Criar bloco' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const added = blockOf(probe.definition, 'orcamento_da_campanha');
    expect(added).toMatchObject({
      type: 'state',
      name: 'Orçamento da campanha',
      state_id: BUDGET_STATE.id,
      key: [],
      update: '',
      outputs: [{ name: 'orcamento_da_campanha_depois', type: 'decimal', scale: 2, expression: 'estado_depois' }],
    });
    expect(probe.definition.root.nodes.at(-1)).toBe(added);
    expect(probe.selection.item).toEqual({ type: 'node', id: 'orcamento_da_campanha' });
    const block = await screen.findByRole('group', { name: 'Orçamento da campanha, Estado' });
    expect(ports(block, 'Produz')).toEqual(['orcamento_da_campanha_depoisdecimal(2)']);
    expect(screen.getByRole('status')).toHaveTextContent('Bloco Orçamento da campanha incluído');
  });

  it('Cancelar fecha o diálogo sem incluir nada e devolve o foco ao botão', async () => {
    const { user, probe } = renderWithDraft(<WorkflowCanvas />, {
      api: (request, url) => (request.method === 'GET' && url.pathname === `/v1/workflows/${WORKFLOW_ID}/states` ? json({ items: [BUDGET_STATE] }) : null),
    });
    await screen.findByRole('group', { name: /^Pontos/ });
    const tool = screen.getByRole('button', { name: 'Estado' });
    await user.click(tool);
    const dialog = await screen.findByRole('dialog', { name: 'Novo bloco de Estado' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(probe.definition.root.nodes.some((candidate) => candidate.type === 'state')).toBe(false);
    await waitFor(() => expect(tool).toHaveFocus());
  });

  it('só leitura: sem a barra de ferramentas', async () => {
    renderWithDraft(<WorkflowCanvas />, { draft: stateDraft(), readOnly: true });
    await screen.findByRole('group', { name: 'Orçamento, Estado' });
    expect(screen.queryByRole('button', { name: 'Estado' })).not.toBeInTheDocument();
  });
});

describe('bloco de Estado fora dos grupos', () => {
  const REASON = 'O bloco de Estado só vale fora dos grupos.';

  /** `stateDraft` with "Total de compras" inside the group "Grupo A", so "Mover para o grupo…" has a target. */
  function withGroup(): Schemas['Draft'] {
    const draft = stateDraft();
    const nodes = draft.definition.root.nodes.map((candidate) =>
      candidate.id === 'calc_total'
        ? {
            id: 'grp_a',
            type: 'group' as const,
            name: 'Grupo A',
            description: null,
            position: { x: 240, y: 160 },
            collapsed: false,
            nodes: [{ ...candidate, position: { x: 0, y: 0 } }],
            outputs: [],
          }
        : candidate,
    );
    return { ...draft, definition: { ...draft.definition, root: { ...draft.definition.root, nodes } } };
  }

  async function openMenu(user: ReturnType<typeof renderWithDraft>['user'], name: string) {
    await user.click(within(node(new RegExp(`^${name},`))).getByRole('button', { name: `Mais ações de ${name}` }));
  }

  it('Agrupar na barra fica desabilitado com o motivo quando a seleção tem um bloco de Estado, e habilitado sem ele', async () => {
    renderWithDraft(<WorkflowCanvas />, { draft: withGroup() });
    await screen.findByRole('group', { name: 'Orçamento, Estado' });
    const agrupar = () => screen.getByRole('button', { name: 'Agrupar' });

    fireEvent.click(within(node(/^Orçamento/)).getByText('Orçamento'));
    expect(agrupar()).toHaveAttribute('aria-disabled', 'true');
    expect(agrupar()).toHaveAccessibleDescription(REASON);

    // Picked with another block, it is still the reason.
    fireEvent.click(within(node(/^Pontos, Cálculo/)).getByText('Pontos'), { shiftKey: true });
    expect(screen.getByRole('status')).toHaveTextContent('2 blocos selecionados para agrupar');
    expect(agrupar()).toHaveAccessibleDescription(REASON);

    fireEvent.click(within(node(/^Pontos finais/)).getByText('Pontos finais'));
    expect(agrupar()).not.toHaveAttribute('aria-disabled');
  });

  it('no menu do bloco de Estado, Agrupar e "Mover para o grupo…" ficam desabilitados com o motivo; num Cálculo, não', async () => {
    const { user, probe } = renderWithDraft(<WorkflowCanvas />, { draft: withGroup() });
    await screen.findByRole('group', { name: 'Orçamento, Estado' });

    await openMenu(user, 'Orçamento');
    const group = await screen.findByRole('menuitem', { name: /^Agrupar/ });
    expect(group).toHaveAttribute('aria-disabled', 'true');
    expect(group).toHaveTextContent(REASON);
    const move = screen.getByRole('menuitem', { name: /^Mover para o grupo…/ });
    expect(move).toHaveAttribute('aria-disabled', 'true');
    expect(move).toHaveTextContent(REASON);
    await user.click(move);
    expect(screen.queryByRole('dialog', { name: 'Mover para o grupo' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());

    await openMenu(user, 'Pontos finais');
    expect(await screen.findByRole('menuitem', { name: 'Agrupar' })).not.toHaveAttribute('aria-disabled');
    expect(screen.getByRole('menuitem', { name: 'Mover para o grupo…' })).not.toHaveAttribute('aria-disabled');
    // The Estado block stays in the root group.
    expect(blockOf(probe.definition, 'orcamento')).toBeDefined();
  });
});

describe('bloco de Estado depois de um Calcular', () => {
  const draft = stateDraft();

  function trace(state: Schemas['TraceState'] | null, status: Schemas['NodeRunStatus'] = 'ok'): Schemas['UnitRunTrace'] {
    return {
      status: status === 'error' ? 'error' : 'ok',
      record_key: null,
      inputs: [],
      nodes: [
        { type: 'calculation', node_id: 'calc_pontos', status: 'ok', values: { pontos: '23.34' }, matched_rule: null, warnings: [], error: null },
        {
          type: 'state',
          node_id: 'orcamento',
          status,
          state,
          values: status === 'error' ? {} : { pontos_concedidos: '23.34', orcamento_restante: '976.66' },
          warnings: [],
          error: status === 'error' ? { code: 'null_result', message: 'A regra deu vazio.' } : null,
        },
      ],
      outputs: { pontos: '23.34' },
      input_hash: 'sha256:75165c8bcd4ca4b534982d17cc7dd60932f8b98416eda295284fc4c82bc6e14f',
      output_hash: null,
      error: null,
      warnings: [],
    };
  }

  const budget = (after: string | null): Schemas['TraceState'] => ({
    state_id: BUDGET_STATE.id,
    state_name: BUDGET_STATE.name,
    key: null,
    before: '1000.00',
    after,
    version: null,
    initial: false,
    applied: false,
  });

  async function renderWithRun(run: Schemas['UnitRunTrace']) {
    simulateApi(draft);
    const queryClient = moduleQueryClient();
    const rendered = renderEditor(draft, queryClient);
    await screen.findByRole('group', { name: /^Orçamento, Estado/ });
    act(() => keepLastUnitRun(queryClient, draft.workflow_id, { revision: draft.revision, definition: rendered.probe.definition, symbols: draft.symbols, trace: run }));
    return rendered;
  }

  it('o bloco mostra "1.000,00 → 976,66" no lugar dos valores, e a próxima edição tira', async () => {
    const { user } = await renderWithRun(trace(budget('976.66')));
    const block = node('Orçamento, Estado, ok no último cálculo');
    expect(within(block).getByText('1.000,00 → 976,66')).toBeInTheDocument();
    expect(within(block).getByRole('group', { name: 'Estado de 1.000,00 para 976,66' })).toBeInTheDocument();
    expect(within(block).queryByRole('list', { name: 'Valores de Orçamento' })).not.toBeInTheDocument();
    expect(within(node(/^Pontos, Cálculo/)).getByRole('list', { name: 'Valores de Pontos' })).toHaveTextContent('pontos23,34');

    node(/^Orçamento/).focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(screen.queryByText('1.000,00 → 976,66')).not.toBeInTheDocument());
    expect(node('Orçamento, Estado')).toBeInTheDocument();
  });

  it('com erro no registro, o depois fica vazio e o erro aparece no bloco', async () => {
    await renderWithRun(trace(budget(null), 'error'));
    const block = node('Orçamento, Estado, erro no último cálculo');
    expect(within(block).getByText('1.000,00 → —')).toBeInTheDocument();
    expect(within(block).getByText('A regra deu vazio.')).toBeInTheDocument();
  });

  it('sem o estado no trace (o bloco não rodou), não mostra antes nem depois', async () => {
    await renderWithRun(trace(null, 'not_run'));
    const block = node('Orçamento, Estado, não rodado no último cálculo');
    expect(within(block).queryByText(/→/)).not.toBeInTheDocument();
  });
});
