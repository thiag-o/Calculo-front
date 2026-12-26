import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import {
  OPERATOR_PERMISSIONS,
  completed,
  execution,
  json,
  problem,
  renderScreen,
  simulateApi,
  type SimulatedApi,
} from '../api/executions.test-support';
import { ExecutionPanel } from '.';

type Execution = Schemas['Execution'];
type Dependency = Schemas['ExecutionDependency'];
type TreeNode = Schemas['ExecutionTreeNode'];

const ROOT = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d01';
const MIDDLE = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d02';
const LEAF = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d03';
const OTHER = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d04';

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi([...OPERATOR_PERMISSIONS, 'errors.ignore', 'executions.reprocess']);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function origin(partial: Partial<Dependency> = {}): Dependency {
  return {
    alias: 'campanha',
    workflow: { id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31', name: 'Origem' },
    version: 1,
    execution: { id: MIDDLE, mode: 'batch', status: 'completed' },
    how: 'triggered',
    unmatched_failed_records: 0,
    ...partial,
  };
}

function node(id: string, name: string, depends_on: string[], partial: Partial<TreeNode> = {}): TreeNode {
  return {
    execution: id,
    workflow: { id: `wf-${id}`, name },
    version: 1,
    status: 'completed',
    mode: 'batch',
    how: null,
    depends_on,
    ...partial,
  };
}

/** Fechamento (root) → Origem (middle) → Base (leaf). */
function threeLevels(requested: string): Schemas['ExecutionTree'] {
  return {
    root_id: ROOT,
    requested_id: requested,
    nodes: [node(ROOT, 'Fechamento', [MIDDLE]), node(MIDDLE, 'Origem', [LEAF], { how: 'triggered' }), node(LEAF, 'Base', [], { how: 'reused', mode: 'dependency' })],
  };
}

/** One level only: the lines of the origins already show it. */
function oneLevel(): Schemas['ExecutionTree'] {
  return { root_id: ROOT, requested_id: ROOT, nodes: [node(ROOT, 'Fechamento', [MIDDLE]), node(MIDDLE, 'Origem', [], { how: 'triggered' })] };
}

function serve(id: string, ...answers: Execution[]) {
  api.respond(`GET /v1/executions/${id}`, ...answers.map((answer) => json(answer)));
  api.respond(`GET /v1/executions/${id}/records`, json({ items: [], next_cursor: null }));
}

function tree(id: string, ...answers: Schemas['ExecutionTree'][]) {
  api.respond(`GET /v1/executions/${id}/tree`, ...answers.map((answer) => json(answer)));
}

const section = () => screen.findByRole('region', { name: 'Dependências' });

describe('Painel da execução: seção Dependências', () => {
  it.each([
    ['triggered', 'Disparada por esta execução'],
    ['reused', 'Resultado reaproveitado'],
    ['joined', 'Já estava rodando'],
  ] as const)('a origem %s diz "%s", com apelido, nome, versão, estado e link', async (how, text) => {
    serve(ROOT, completed({ id: ROOT, dependencies: [origin({ how, version: 2 })] }));
    tree(ROOT, oneLevel());
    const onOpenExecution = vi.fn();
    const { user } = renderScreen(<ExecutionPanel executionId={ROOT} onOpenExecution={onOpenExecution} />);

    const line = within(within(await section()).getByRole('list', { name: 'Origens' })).getByRole('listitem');
    for (const part of ['campanha', 'Origem', 'v2', 'Entregue', text]) expect(line).toHaveTextContent(part);
    await user.click(within(line).getByRole('button', { name: 'Abrir a execução de Origem, origem campanha' }));
    expect(onOpenExecution).toHaveBeenCalledWith(MIDDLE);
    await waitFor(() => expect(screen.queryByText('Carregando a árvore de execuções')).not.toBeInTheDocument());
    // One level: the lines say it all, without the tree.
    expect(screen.queryByRole('list', { name: 'Árvore de execuções' })).not.toBeInTheDocument();
  });

  it.each([
    [1, '1 registro com erro em Origem não pôde ser ligado a nenhum registro daqui.'],
    [2, '2 registros com erro em Origem não puderam ser ligados a nenhum registro daqui.'],
  ])('avisa sobre %i registro(s) da origem que não bloquearam ninguém', async (count, text) => {
    serve(ROOT, completed({ id: ROOT, dependencies: [origin({ unmatched_failed_records: count })] }));
    tree(ROOT, oneLevel());
    renderScreen(<ExecutionPanel executionId={ROOT} />);

    expect(within(await section()).getByText(text)).toBeInTheDocument();
  });

  it('a árvore de 3 níveis pedida pela folha é uma lista aninhada, com a execução atual marcada e o pai com link', async () => {
    serve(LEAF, completed({ id: LEAF, mode: 'dependency', parent_execution: { id: MIDDLE } }));
    tree(LEAF, threeLevels(LEAF));
    const onOpenExecution = vi.fn();
    const { user } = renderScreen(<ExecutionPanel executionId={LEAF} onOpenExecution={onOpenExecution} />);

    const list = await screen.findByRole('list', { name: 'Árvore de execuções' });
    const [root] = within(list).getAllByRole('listitem');
    const nested = within(root!).getAllByRole('list')[0]!;
    expect(within(nested).getAllByRole('listitem')).toHaveLength(2);
    const current = list.querySelector('[aria-current="true"]')!;
    expect(current).toHaveTextContent('Base');
    expect(current).toHaveTextContent('Esta execução');
    expect(current).toHaveTextContent('Sem entrega');
    expect(within(list).queryByRole('button', { name: 'Base' })).not.toBeInTheDocument();
    // Every finished node says whether it delivered, by the `mode` of the node (D363).
    expect(within(list).getAllByText('Entregue')).toHaveLength(2);

    const dependencies = await section();
    expect(dependencies).toHaveTextContent('Disparada por Origem');
    await user.click(within(dependencies).getByRole('button', { name: 'Origem' }));
    expect(onOpenExecution).toHaveBeenCalledWith(MIDDLE);
  });

  it('o modo do nó decide entre "Entregue" e "Sem entrega", em qualquer nível, e cada link tem um nome próprio', async () => {
    serve(ROOT, completed({ id: ROOT, dependencies: [origin()] }));
    tree(ROOT, {
      root_id: ROOT,
      requested_id: ROOT,
      nodes: [
        node(ROOT, 'Fechamento', [MIDDLE]),
        node(MIDDLE, 'Origem', [LEAF, OTHER], { how: 'triggered' }),
        node(LEAF, 'Base', [], { how: 'reused', mode: 'batch' }),
        node(OTHER, 'Base', [], { how: 'reused', mode: 'dependency', version: null }),
      ],
    });
    const onOpenExecution = vi.fn();
    const { user } = renderScreen(<ExecutionPanel executionId={ROOT} onOpenExecution={onOpenExecution} />);

    const list = await screen.findByRole('list', { name: 'Árvore de execuções' });
    expect(within(list).getByRole('button', { name: 'Abrir a execução de Base, v1, Entregue' })).toBeInTheDocument();
    expect(within(list).getByRole('button', { name: 'Abrir a execução de Origem, v1, Entregue' })).toBeInTheDocument();
    await user.click(within(list).getByRole('button', { name: 'Abrir a execução de Base, rascunho, Sem entrega' }));
    expect(onOpenExecution).toHaveBeenCalledWith(OTHER);
  });

  it('sem dependência: sem a seção e sem pedido da árvore', async () => {
    serve(ROOT, completed({ id: ROOT }));
    renderScreen(<ExecutionPanel executionId={ROOT} />);

    await screen.findByRole('region', { name: 'Resumo' });
    expect(screen.queryByRole('region', { name: 'Dependências' })).not.toBeInTheDocument();
    expect(api.callsTo(`GET /v1/executions/${ROOT}/tree`)).toHaveLength(0);
  });

  it('a falha da árvore mantém as origens e deixa tentar de novo', async () => {
    serve(ROOT, completed({ id: ROOT, dependencies: [origin()] }));
    api.respond(`GET /v1/executions/${ROOT}/tree`, problem(500, 'internal_error'), json(threeLevels(ROOT)));
    const { user } = renderScreen(<ExecutionPanel executionId={ROOT} />);

    const dependencies = await section();
    expect(await within(dependencies).findByText('Não foi possível carregar a árvore de execuções')).toBeInTheDocument();
    expect(within(dependencies).getByRole('list', { name: 'Origens' })).toBeInTheDocument();
    await user.click(within(dependencies).getByRole('button', { name: 'Tentar de novo' }));
    expect(await within(dependencies).findByRole('list', { name: 'Árvore de execuções' })).toBeInTheDocument();
  });

  it('a espera passa para "Calculando" sem recarregar a página, com a seção atualizada', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const running = origin({ execution: { id: MIDDLE, mode: 'batch', status: 'calculating' } });
    serve(
      ROOT,
      execution({ id: ROOT, status: 'awaiting_dependencies', dependencies: [running] }),
      execution({ id: ROOT, status: 'calculating', dependencies: [origin()] }),
    );
    const waiting = oneLevel();
    tree(ROOT, { ...waiting, nodes: waiting.nodes.map((item) => ({ ...item, status: 'calculating' as const })) });
    renderScreen(<ExecutionPanel executionId={ROOT} />, { advanceTimers: (ms) => vi.advanceTimersByTime(ms) });

    expect(await screen.findByText('Aguardando dependências')).toBeInTheDocument();
    const treeCalls = () => api.callsTo(`GET /v1/executions/${ROOT}/tree`).length;
    await waitFor(() => expect(treeCalls()).toBe(1));
    await vi.advanceTimersByTimeAsync(2100);

    await waitFor(() => expect(screen.queryByText('Aguardando dependências')).not.toBeInTheDocument());
    expect(screen.getByText('Calculando')).toBeInTheDocument();
    expect(within(await section()).getByText('Entregue')).toBeInTheDocument();
    expect(treeCalls()).toBeGreaterThan(1);
  });
});

describe('Painel da execução: falha e cancelamento com dependências', () => {
  it('dependency_failed mostra a mensagem da API e a origem que não terminou, com o link dela', async () => {
    const message = 'Um workflow de que este depende não terminou. Nada foi entregue.';
    const other = origin({ alias: 'base', workflow: { id: 'w2', name: 'Base' }, execution: { id: LEAF, mode: 'batch', status: 'completed' } });
    const failed = origin({ execution: { id: MIDDLE, mode: 'batch', status: 'aborted' } });
    serve(ROOT, execution({ id: ROOT, status: 'aborted', abort_reason: { code: 'dependency_failed', message }, dependencies: [other, failed] }));
    tree(ROOT, oneLevel());
    const onOpenExecution = vi.fn();
    const { user } = renderScreen(<ExecutionPanel executionId={ROOT} onOpenExecution={onOpenExecution} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(message);
    expect(alert).toHaveTextContent('Não terminou: Origem');
    expect(alert).not.toHaveTextContent('Base');
    await user.click(within(alert).getByRole('button', { name: 'Abrir a execução que não terminou, de Origem' }));
    expect(onOpenExecution).toHaveBeenCalledWith(MIDDLE);
  });

  it('dependency_result_unavailable mostra só a mensagem', async () => {
    const message = 'O resultado de um workflow de que este depende não está mais disponível. Execute de novo. Nada foi entregue.';
    serve(
      ROOT,
      execution({ id: ROOT, status: 'aborted', abort_reason: { code: 'dependency_result_unavailable', message }, dependencies: [origin()] }),
    );
    tree(ROOT, oneLevel());
    renderScreen(<ExecutionPanel executionId={ROOT} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(`dependency_result_unavailable ${message}`);
    expect(within(alert).queryByRole('button')).not.toBeInTheDocument();
    expect(alert.textContent).toBe(`Execução abortadadependency_result_unavailable ${message} `);
  });

  const NOTE = 'As execuções que esta disparou, e que ninguém mais espera, também serão canceladas.';

  it.each([
    ['com filha viva', 'triggered', 'calculating', true],
    ['com filha já terminada', 'triggered', 'completed', false],
    ['com origem só aproveitada em andamento', 'joined', 'calculating', false],
  ] as const)('o cancelamento %s', async (_case, how, status, mentioned) => {
    serve(ROOT, execution({ id: ROOT, status: 'awaiting_dependencies', dependencies: [origin({ how, execution: { id: MIDDLE, mode: 'batch', status } })] }));
    tree(ROOT, oneLevel());
    const { user } = renderScreen(<ExecutionPanel executionId={ROOT} />);

    await user.click(await screen.findByRole('button', { name: 'Cancelar execução' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancelar execução' });
    expect(dialog).toHaveTextContent('Nada foi calculado ainda');
    if (mentioned) expect(dialog).toHaveTextContent(NOTE);
    else expect(dialog).not.toHaveTextContent(NOTE);
  });
});

describe('Painel da execução: cancelar um "Cálculo para outro workflow"', () => {
  const dependency = (status: Execution['status']) =>
    execution({ id: MIDDLE, mode: 'dependency', status, parent_execution: { id: ROOT } });

  it.each([
    ['awaiting_dependencies', 'Nada foi calculado ainda. Não é possível desfazer.'],
    ['calculating', 'Os registros já calculados são descartados. Não é possível desfazer.'],
  ] as const)('em %s, o diálogo não fala em CSV nem em entrega', async (status, text) => {
    serve(MIDDLE, dependency(status));
    tree(MIDDLE, oneLevel());
    const { user } = renderScreen(<ExecutionPanel executionId={MIDDLE} />);

    await user.click(await screen.findByRole('button', { name: 'Cancelar execução' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancelar execução' });
    expect(dialog).toHaveTextContent(text);
    expect(dialog).not.toHaveTextContent(/CSV|entreg/i);
  });

  const DECIDERS = ['executions.view', 'executions.trigger'];
  const VIEWERS = ['executions.view'];

  it.each([
    ['com', DECIDERS, true],
    ['sem', VIEWERS, false],
  ] as const)('%s executions.trigger, Cancelar execução e Prosseguir', async (_case, permissions, allowed) => {
    api = simulateApi([...permissions]);
    serve(MIDDLE, dependency('calculating'));
    tree(MIDDLE, oneLevel());
    renderScreen(<ExecutionPanel executionId={MIDDLE} />);
    await screen.findByText('Cálculo para outro workflow');
    if (allowed) expect(screen.getByRole('button', { name: 'Cancelar execução' })).toBeInTheDocument();
    else expect(screen.queryByRole('button', { name: 'Cancelar execução' })).not.toBeInTheDocument();
  });

  it.each([
    ['com', DECIDERS, true],
    ['sem', VIEWERS, false],
  ] as const)('%s executions.trigger, aguardando decisão', async (_case, permissions, allowed) => {
    api = simulateApi([...permissions]);
    serve(MIDDLE, dependency('awaiting_decision'));
    tree(MIDDLE, oneLevel());
    renderScreen(<ExecutionPanel executionId={MIDDLE} />);
    await screen.findByText('Cálculo para outro workflow');
    if (allowed) {
      expect(screen.getByRole('button', { name: 'Prosseguir' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Cancelar/ })).toBeInTheDocument();
    } else {
      expect(screen.queryByRole('button', { name: 'Prosseguir' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Cancelar/ })).not.toBeInTheDocument();
      expect(screen.getByText('Só quem executa lotes pode decidir.')).toBeInTheDocument();
    }
  });
});

describe('Painel da execução: modo "Cálculo para outro workflow"', () => {
  it('terminado é "Sem entrega", sem CSV nem reprocessamento, e com "Ignorar com justificativa"', async () => {
    serve(MIDDLE, completed({ id: MIDDLE, mode: 'dependency', parent_execution: { id: ROOT } }));
    tree(MIDDLE, oneLevel());
    renderScreen(<ExecutionPanel executionId={MIDDLE} />);

    expect(await screen.findByText('Cálculo para outro workflow')).toBeInTheDocument();
    expect(screen.getAllByText('Sem entrega').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Baixar CSV' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reprocessar/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Fases' })).queryByText('Entrega')).not.toBeInTheDocument();
  });

  it('com erros continua "Com erros", sem os três botões, e ignora com justificativa', async () => {
    serve(
      MIDDLE,
      completed({
        id: MIDDLE,
        mode: 'dependency',
        status: 'completed_with_errors',
        parent_execution: { id: ROOT },
        totals: { read: 10, ok: 8, ok_with_warnings: 0, error: 2, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
        error_groups: [{ node_id: 'produto', node_name: 'Produto', code: 'no_match', count: 2, paths: [] }],
      }),
    );
    tree(MIDDLE, oneLevel());
    renderScreen(<ExecutionPanel executionId={MIDDLE} />);

    expect(await screen.findByRole('button', { name: /Ignorar com justificativa/ })).toBeInTheDocument();
    expect(screen.getByText('Com erros')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Baixar CSV' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Reprocessar/ })).not.toBeInTheDocument();
  });
});
