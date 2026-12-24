import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, problem } from '../api/executions.test-support';
import { ANALYSIS, KEYS, TRACES, failedRecord, saveAsTest, setUpDebug } from './debug.test-support';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function panel() {
  return screen.getByRole('complementary', { name: 'Bloco selecionado' });
}

function valueOf(section: HTMLElement, name: string): string {
  const term = within(section).getByText(name, { selector: 'dt' });
  return term.nextElementSibling?.textContent ?? '';
}

async function opened() {
  await screen.findByRole('button', { name: 'Bloco Pontos' });
  return panel();
}

describe('Depurar: o registro do exemplo que falhou', () => {
  it('mostra o topo com a chave, o status, a versão e o bloco que falhou selecionado com o erro', async () => {
    const { canvas } = setUpDebug();

    const side = await opened();

    expect(screen.getByRole('heading', { level: 1, name: 'Depurar o registro nota_id 22 · item_seq 2' })).toBeInTheDocument();
    expect(screen.getByText('v2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bloco Pontos' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(side).getByRole('heading', { name: 'Pontos' })).toBeInTheDocument();
    expect(within(side).getByText('Pontos · numeric_overflow')).toBeInTheDocument();
    expect(within(side).getAllByText('O resultado de base * 1e30 passou do limite.').length).toBeGreaterThan(0);
    expect(canvas.last()).toEqual(
      expect.objectContaining({ selectedNodeId: 'calc_pontos', analysis: ANALYSIS, definition: expect.objectContaining({ kind: 'batch' }) }),
    );
  });

  it('formata as entradas do bloco que falhou pelos tipos congelados', async () => {
    setUpDebug();

    const side = await opened();
    const inputs = within(side).getByRole('region', { name: 'Entradas' });

    expect(valueOf(inputs, 'base')).toBe('3.000,00');
    expect(valueOf(inputs, 'data_emissao')).toBe('10/02/2026');
    expect(within(side).getByRole('region', { name: 'Saídas' })).toHaveTextContent('Sem saídas: o bloco falhou neste registro.');
  });

  it('passa ao canvas os tipos congelados como símbolos', async () => {
    const { canvas } = setUpDebug();

    await opened();

    expect(canvas.last().symbols).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'valor_item', type: 'decimal', scale: 2 })]));
  });
});

describe('Depurar: a troca de bloco pelo canvas', () => {
  it('o bloco escolhido no canvas mostra o que leu e o que deu neste registro', async () => {
    const { user } = setUpDebug();
    await opened();

    await user.click(screen.getByRole('button', { name: 'Bloco Base' }));

    const side = panel();
    expect(within(side).getByRole('heading', { name: 'Base' })).toBeInTheDocument();
    expect(valueOf(within(side).getByRole('region', { name: 'Entradas' }), 'valor_item')).toBe('1.500,00');
    expect(valueOf(within(side).getByRole('region', { name: 'Entradas' }), 'quantidade')).toBe('2');
    expect(valueOf(within(side).getByRole('region', { name: 'Saídas' }), 'base')).toBe('3.000,00');
    expect(screen.getByRole('button', { name: 'Bloco Base' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('a Tabela de Decisão diz a regra que casou', async () => {
    const { user } = setUpDebug();
    await opened();

    await user.click(screen.getByRole('button', { name: 'Bloco Fator' }));

    expect(within(panel()).getByText('Regra 2 casou')).toBeInTheDocument();
    expect(valueOf(within(panel()).getByRole('region', { name: 'Saídas' }), 'fator')).toBe('0,1500');
  });

  it('sem bloco selecionado, o painel diz o que fazer', async () => {
    const { user } = setUpDebug();
    await opened();

    await user.click(screen.getByRole('button', { name: 'Tirar a seleção' }));

    expect(within(panel()).getByText('Nenhum bloco selecionado')).toBeInTheDocument();
    // The error of the record stays on top.
    expect(within(panel()).getByText('Pontos · numeric_overflow')).toBeInTheDocument();
  });
});

describe('Depurar: sem a análise da definição', () => {
  it('cai no canvas sem ligações: as entradas só do bloco que falhou, e a nota diz por quê', async () => {
    const { user, canvas } = setUpDebug({ analysis: problem(403, 'no_permission') });

    const side = await opened();

    expect(screen.getByText(/Não foi possível ler as ligações da definição/)).toBeInTheDocument();
    expect(canvas.last().analysis).toBeNull();
    expect(valueOf(within(side).getByRole('region', { name: 'Entradas' }), 'base')).toBe('3.000,00');

    await user.click(screen.getByRole('button', { name: 'Bloco Base' }));
    expect(within(panel()).getByRole('region', { name: 'Entradas' })).toHaveTextContent('Sem as ligações da definição, as entradas deste bloco não aparecem.');
    expect(valueOf(within(panel()).getByRole('region', { name: 'Saídas' }), 'base')).toBe('3.000,00');
  });
});

describe('Depurar: Anterior e Próximo no grupo de erro', () => {
  it('mostra a posição no grupo e vai ao anterior e ao próximo', async () => {
    const { user, onOpenRecord } = setUpDebug();
    await opened();

    const nav = screen.getByRole('group', { name: 'Registros do mesmo erro' });
    expect(await within(nav).findByText('2 de 3')).toBeInTheDocument();

    await user.click(within(nav).getByRole('button', { name: 'Próximo' }));
    expect(onOpenRecord).toHaveBeenLastCalledWith(KEYS[2]);
    await user.click(within(nav).getByRole('button', { name: 'Anterior' }));
    expect(onOpenRecord).toHaveBeenLastCalledWith(KEYS[0]);
  });

  it('pelas setas do teclado, fora do canvas', async () => {
    const { user, onOpenRecord } = setUpDebug();
    await opened();
    await screen.findByText('2 de 3');

    screen.getByRole('button', { name: 'Voltar para a execução' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(onOpenRecord).toHaveBeenLastCalledWith(KEYS[2]);
    await user.keyboard('{ArrowLeft}');
    expect(onOpenRecord).toHaveBeenLastCalledWith(KEYS[0]);

    // On the canvas the arrows are its own.
    onOpenRecord.mockClear();
    screen.getByRole('button', { name: 'Bloco Base' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(onOpenRecord).not.toHaveBeenCalled();
  });

  it('o primeiro do grupo desabilita o Anterior com o motivo', async () => {
    const { user, onOpenRecord } = setUpDebug({ resultKey: KEYS[0] });
    await opened();
    await screen.findByText('1 de 3');

    const previous = screen.getByRole('button', { name: 'Anterior' });
    expect(previous).toHaveAttribute('aria-disabled', 'true');
    expect(previous).toHaveAccessibleDescription('Este é o primeiro registro do grupo.');
    screen.getByRole('button', { name: 'Voltar para a execução' }).focus();
    await user.keyboard('{ArrowLeft}');
    expect(onOpenRecord).not.toHaveBeenCalled();
  });

  it('o último do grupo desabilita o Próximo com o motivo', async () => {
    setUpDebug({ resultKey: KEYS[2] });
    await opened();
    await screen.findByText('3 de 3');

    expect(screen.getByRole('button', { name: 'Próximo' })).toHaveAccessibleDescription('Este é o último registro do grupo.');
  });

  it('pede os registros do grupo com o status, o nó e o código', async () => {
    const { api } = setUpDebug();
    await screen.findByText('2 de 3');

    const [request] = api.callsTo(`GET /v1/executions/${failedRecord().execution_id}/records`);
    const query = new URL(request!.url).searchParams;
    expect(query.getAll('status')).toEqual(['error']);
    expect(query.get('node_id')).toBe('calc_pontos');
    expect(query.get('code')).toBe('numeric_overflow');
  });
});

describe('Depurar: o trace mínimo', () => {
  it('no lugar do canvas, a nota e o link para o painel', async () => {
    const { user, canvas, onBack } = setUpDebug({ record: json(failedRecord(KEYS[1], 'minimal')) });

    expect(await screen.findByText('Esta execução guardou o trace mínimo. Não há valores para depurar.')).toBeInTheDocument();
    expect(canvas.calls).toHaveLength(0);
    expect(screen.queryByRole('complementary', { name: 'Bloco selecionado' })).not.toBeInTheDocument();

    const back = screen.getAllByRole('button', { name: 'Voltar para a execução' });
    expect(back).toHaveLength(2);
    await user.click(back[1]!);
    expect(onBack).toHaveBeenCalled();
  });
});

describe('Depurar: Salvar como teste', () => {
  it('com test_cases.edit aparece no topo, com o registro', async () => {
    setUpDebug({ permissions: [...TRACES, 'test_cases.edit'], renderRecordAction: saveAsTest });

    expect(await screen.findByRole('button', { name: 'Salvar como teste' })).toBeInTheDocument();
  });

  it('sem test_cases.edit não aparece', async () => {
    setUpDebug({ renderRecordAction: saveAsTest });

    await opened();
    expect(screen.queryByRole('button', { name: 'Salvar como teste' })).not.toBeInTheDocument();
  });

  it('a render prop recebe o workflow, a execução e o registro', async () => {
    const renderRecordAction = vi.fn(() => null);
    setUpDebug({ renderRecordAction });

    await opened();
    expect(renderRecordAction).toHaveBeenCalledWith(expect.objectContaining({ resultKey: KEYS[1], record: expect.objectContaining({ status: 'error' }) }));
  });
});

describe('Depurar: os quatro estados', () => {
  it('carregando: o esqueleto enquanto o registro vem', async () => {
    setUpDebug({ record: new Promise(() => {}) as unknown as Response });

    expect(await screen.findByText('Carregando o registro')).toBeInTheDocument();
  });

  it('erro: diz o que houve, tenta de novo e volta para a execução', async () => {
    const { user, api, onBack } = setUpDebug({ record: problem(404, 'record_not_found') });

    expect(await screen.findByText('Esta execução não tem o trace deste registro. Volte para a execução e escolha outro registro.')).toBeInTheDocument();
    api.respond(`GET /v1/executions/${failedRecord().execution_id}/records/${KEYS[1]}`, json(failedRecord()));
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('button', { name: 'Bloco Pontos' })).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Voltar para a execução' })[0]!);
    expect(onBack).toHaveBeenCalled();
  });

  it('com o armazenamento fora do ar (503 storage_unavailable), mostra o texto da API e Tentar de novo lê o mesmo registro de novo', async () => {
    const down = 'O armazenamento está fora do ar. Tente de novo em instantes.';
    const { user, api } = setUpDebug({ record: problem(503, 'storage_unavailable', { detail: down }) });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível abrir o registro');
    expect(alert).toHaveTextContent(down);
    const route = `GET /v1/executions/${failedRecord().execution_id}/records/${KEYS[1]}`;
    api.respond(route, json(failedRecord()));
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByRole('button', { name: 'Bloco Pontos' })).toBeInTheDocument();
    const calls = api.callsTo(route);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.url).toBe(calls[0]!.url);
  });

  it('vazio e sucesso: sem bloco, o painel pede um; com bloco, mostra os valores', async () => {
    const { user } = setUpDebug();
    const side = await opened();
    expect(within(side).getByRole('heading', { name: 'Pontos' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tirar a seleção' }));
    expect(within(panel()).getByText('Escolha um bloco no canvas para ver as entradas e as saídas dele neste registro.')).toBeInTheDocument();
  });
});

describe('Depurar: navegação por teclado', () => {
  it('Tab começa em Voltar para a execução e passa pela navegação do grupo', async () => {
    const { user } = setUpDebug();
    await opened();
    await screen.findByText('2 de 3');

    await user.tab();
    expect(screen.getByRole('button', { name: 'Voltar para a execução' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Anterior' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Próximo' })).toHaveFocus();
  });

  it('Enter num bloco do canvas leva o foco ao painel do bloco', async () => {
    const { user } = setUpDebug();
    await opened();

    await user.click(screen.getByRole('button', { name: 'Abrir bloco' }));

    await waitFor(() => expect(panel()).toHaveFocus());
  });
});

describe('Depurar: o registro bloqueado', () => {
  it('no lugar do canvas, o motivo e o link para o painel, sem navegar pelos erros', async () => {
    const record = { ...failedRecord(), status: 'blocked', trace: null, outputs: null };
    const { canvas } = setUpDebug({ record: json(record) });

    expect(await screen.findByText('O registro parou antes do cálculo.')).toBeInTheDocument();
    expect(canvas.calls).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Próximo' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Voltar para a execução' })).toHaveLength(2);
  });
});
