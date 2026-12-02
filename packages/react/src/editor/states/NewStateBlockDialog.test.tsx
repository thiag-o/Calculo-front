import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NewStateBlockDialog } from './NewStateBlockDialog';
import { newStateBlock } from './stateNode';
import { CREATED_ID, ORCAMENTO, TETO, choose, orcamentoBlock, renderState, simulateApi, stateDraft } from './states.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderDialog(draft = stateDraft()) {
  const onCreate = vi.fn();
  const onClose = vi.fn();
  const rendered = renderState({ id: null, draft, extra: <NewStateBlockDialog position={{ x: 96, y: 320 }} onCreate={onCreate} onClose={onClose} /> });
  return { ...rendered, onCreate, onClose };
}

describe('Novo bloco de Estado', () => {
  it('cria o bloco sobre um estado do workflow, com a saída padrão e a chave ligada sozinha', async () => {
    simulateApi();
    const { user, onCreate } = renderDialog();

    const dialog = screen.getByRole('dialog', { name: 'Novo bloco de Estado' });
    const create = within(dialog).getByRole('button', { name: 'Criar bloco' });
    expect(create).toHaveAttribute('aria-disabled', 'true');
    expect(create).toHaveAccessibleDescription('Escolha o estado do bloco.');

    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: 'Estado' })).toBeInTheDocument());
    await choose(user, 'Estado', 'Teto por cliente · Por chave: cliente_id');
    await user.click(within(dialog).getByRole('button', { name: 'Criar bloco' }));

    expect(onCreate).toHaveBeenCalledWith({
      id: 'teto_por_cliente',
      type: 'state',
      name: 'Teto por cliente',
      description: null,
      position: { x: 96, y: 320 },
      state_id: TETO.id,
      key: [{ part: 'cliente_id', variable: 'cliente_id' }],
      update: '',
      outputs: [{ name: 'teto_por_cliente_depois', type: 'decimal', scale: 2, expression: 'estado_depois' }],
      rounding_mode: null,
    });
  });

  it('"Novo estado…" abre o diálogo do estado novo e volta com ele escolhido', async () => {
    simulateApi();
    const { user, onCreate } = renderDialog();

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Estado' })).toBeInTheDocument());
    await choose(user, 'Estado', 'Novo estado…');
    const stateDialog = await screen.findByRole('dialog', { name: 'Novo estado' });
    await user.type(within(stateDialog).getByRole('textbox', { name: 'Nome' }), 'Reserva da campanha');
    await user.type(within(stateDialog).getByRole('textbox', { name: 'Valor' }), '0');
    await user.click(within(stateDialog).getByRole('button', { name: 'Salvar' }));

    const dialog = await screen.findByRole('dialog', { name: 'Novo bloco de Estado' });
    expect(within(dialog).getByRole('combobox', { name: 'Estado' })).toHaveTextContent('Reserva da campanha · Global');
    await user.click(within(dialog).getByRole('button', { name: 'Criar bloco' }));
    expect(onCreate.mock.calls[0]![0]).toMatchObject({ id: 'reserva_da_campanha', state_id: CREATED_ID, key: [], outputs: [{ name: 'reserva_da_campanha_depois' }] });
  });

  it('só leitura: Criar bloco fica desabilitado com o motivo, sem Novo estado…', async () => {
    simulateApi();
    const onCreate = vi.fn();
    const { user } = renderState({
      id: null,
      readOnly: true,
      extra: <NewStateBlockDialog position={{ x: 0, y: 0 }} onCreate={onCreate} onClose={vi.fn()} />,
    });

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Estado' })).toBeInTheDocument());
    await user.click(screen.getByRole('combobox', { name: 'Estado' }));
    expect(screen.queryByRole('option', { name: 'Novo estado…' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'Teto por cliente · Por chave: cliente_id' }));
    const create = screen.getByRole('button', { name: 'Criar bloco' });
    expect(create).toHaveAttribute('aria-disabled', 'true');
    expect(create).toHaveAccessibleDescription('Você não tem permissão para editar este workflow');
    await user.click(create);
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('diz quando os estados do workflow não carregam', async () => {
    simulateApi({ states: 'error' });
    renderDialog();

    expect(await screen.findByText('Não foi possível carregar os estados do workflow.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });
});

describe('newStateBlock', () => {
  it('escolhe um id e uma saída livres quando o nome sugerido já existe', () => {
    const definition = stateDraft([orcamentoBlock({ id: 'orcamento_da_campanha', outputs: [{ name: 'orcamento_da_campanha_depois', type: 'decimal', scale: 2, expression: 'estado_depois' }] })]).definition;
    const block = newStateBlock(definition, ORCAMENTO, { x: 0, y: 0 });
    expect(block.id).toBe('orcamento_da_campanha_2');
    expect(block.outputs).toEqual([{ name: 'orcamento_da_campanha_2_depois', type: 'decimal', scale: 2, expression: 'estado_depois' }]);
  });

  it('dá a saída do tipo do estado, sem casas fora do decimal', () => {
    const block = newStateBlock(stateDraft().definition, { ...TETO, name: '2026 campanha', value_type: 'integer', scale: null }, { x: 0, y: 0 });
    expect(block.id).toBe('estado_2026_campanha');
    expect(block.outputs).toEqual([{ name: 'estado_2026_campanha_depois', type: 'integer', expression: 'estado_depois' }]);
  });
});
