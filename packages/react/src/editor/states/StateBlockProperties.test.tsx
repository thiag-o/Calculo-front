import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormulaEditorProps } from '../../formula';
import {
  ORCAMENTO,
  TETO,
  choose,
  currentBlock,
  orcamentoBlock,
  problem,
  renderState,
  scoped,
  simulateApi,
  stateDraft,
  tetoBlock,
} from './states.test-support';

// The Monaco editor has its own tests (F52, F157); here a plain field shows what the block gives it, the field it is in too.
vi.mock('../../formula', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../formula')>()),
  FormulaEditor: ({ value, onChange, problems = [], readOnly, stateField, context, 'aria-label': label }: FormulaEditorProps) => (
    <div>
      <textarea
        aria-label={label}
        value={value}
        readOnly={readOnly}
        data-context={context}
        data-state-field={stateField ? `${stateField.nodeId}:${stateField.scope}` : ''}
        onChange={(event) => onChange(event.target.value)}
      />
      {problems.map((item) => (
        <p key={item.message}>{item.message}</p>
      ))}
    </div>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** `a` comes before `b` in the document. */
function before(a: Element, b: Element): boolean {
  return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
}

async function stateSelect() {
  return screen.findByRole('combobox', { name: scoped('Estado') });
}

describe('Propriedades do bloco de Estado', () => {
  it('mostra os campos na ordem da E9-22, com os textos de ajuda', async () => {
    simulateApi();
    renderState({ onOpenState: vi.fn() });

    expect(screen.getByRole('heading', { name: 'Estado' })).toBeInTheDocument();
    expect(screen.getByText('orcamento')).toBeInTheDocument();
    const name = screen.getByRole('textbox', { name: scoped('Nome do bloco') });
    expect(name).toHaveValue('Orçamento');
    const state = await stateSelect();
    expect(state).toHaveTextContent('Orçamento da campanha · Global');
    expect(screen.getByText('Decimal, 2 casas', { exact: false })).toHaveTextContent('Decimal, 2 casas · Global');
    const edit = screen.getByRole('button', { name: 'Editar estado (Orçamento da campanha)' });
    const open = await screen.findByRole('button', { name: 'Abrir estado' });
    const rule = screen.getByRole('textbox', { name: 'Regra de atualização de Orçamento' });
    expect(rule).toHaveValue('estado - MÍN(pontos, estado)');
    expect(screen.getByText('Use estado para o valor antes deste registro.')).toBeInTheDocument();
    expect(screen.getByText('Use estado_antes e estado_depois.')).toBeInTheDocument();
    const outputs = screen.getByRole('group', { name: 'Saídas' });
    const firstOutput = within(outputs).getByRole('group', { name: 'Saída pontos_concedidos' });
    expect(within(firstOutput).getByRole('textbox', { name: scoped('Nome', 'pontos_concedidos') })).toHaveValue('pontos_concedidos');
    expect(within(firstOutput).getByRole('combobox', { name: scoped('Tipo', 'pontos_concedidos') })).toHaveTextContent('Decimal');
    expect(within(firstOutput).getByRole('textbox', { name: scoped('Casas decimais', 'pontos_concedidos') })).toHaveValue('2');
    expect(within(firstOutput).getByRole('textbox', { name: 'Fórmula de pontos_concedidos' })).toHaveValue('estado_antes - estado_depois');
    const rounding = screen.getByRole('combobox', { name: scoped('Modo de arredondamento') });
    expect(rounding).toHaveTextContent('Herdar do workflow');
    // Global: no key.
    expect(screen.queryByRole('group', { name: 'Chave' })).not.toBeInTheDocument();

    for (const [first, second] of [
      [name, state],
      [state, edit],
      [edit, open],
      [open, rule],
      [rule, outputs],
      [outputs, rounding],
    ] as const) {
      expect(before(first, second)).toBe(true);
    }
  });

  it('dá a cada fórmula o campo certo do bloco: estado na regra, estado_antes e estado_depois nas saídas', () => {
    simulateApi();
    renderState();

    const rule = screen.getByRole('textbox', { name: 'Regra de atualização de Orçamento' });
    expect(rule).toHaveAttribute('data-state-field', 'orcamento:update');
    expect(rule).toHaveAttribute('data-context', 'calculation');
    expect(screen.getByRole('textbox', { name: 'Fórmula de pontos_concedidos' })).toHaveAttribute('data-state-field', 'orcamento:outputs');
    expect(screen.getByRole('textbox', { name: 'Fórmula de orcamento_restante' })).toHaveAttribute('data-state-field', 'orcamento:outputs');
  });

  it('o estado por chave mostra uma linha por parte, só com as variáveis lineares visíveis do tipo da parte', async () => {
    simulateApi();
    const { user } = renderState({ id: 'teto' });

    expect(await stateSelect()).toHaveTextContent('Teto por cliente · Por chave: cliente_id');
    const key = screen.getByRole('group', { name: 'Chave' });
    expect(within(key).getByText('cliente_id ←')).toBeInTheDocument();
    const variable = within(key).getByRole('combobox', { name: 'Variável (cliente_id)' });
    expect(variable).toHaveTextContent('cliente_id');
    await user.click(variable);
    const options = (await screen.findAllByRole('option')).map((option) => option.textContent);
    // Integers, linear and visible: the inputs; not the text, not the decimal, not the block's own outputs.
    expect(options).toEqual(['cliente_id', 'codigo_cliente']);
  });

  describe('cada campo grava no rascunho', () => {
    it('o nome do bloco', async () => {
      simulateApi();
      const { user } = renderState();
      const name = screen.getByRole('textbox', { name: scoped('Nome do bloco') });
      await user.clear(name);
      await user.type(name, 'Orçamento total');
      expect(currentBlock().name).toBe('Orçamento total');
    });

    it('o estado (state_id), com a chave das partes do estado novo', async () => {
      simulateApi();
      const { user } = renderState({ draft: stateDraft([orcamentoBlock()]) });
      await choose(user, await stateSelect().then(() => scoped('Estado')), 'Teto por cliente · Por chave: cliente_id');
      expect(currentBlock().state_id).toBe(TETO.id);
      expect(currentBlock().key).toEqual([{ part: 'cliente_id', variable: 'cliente_id' }]);
      // And back to the global one: the key goes.
      await choose(user, scoped('Estado'), 'Orçamento da campanha · Global');
      expect(currentBlock()).toMatchObject({ state_id: ORCAMENTO.id, key: [] });
    });

    it('a chave (key)', async () => {
      simulateApi();
      const { user } = renderState({ id: 'teto' });
      await stateSelect();
      await choose(user, 'Variável (cliente_id)', 'codigo_cliente');
      expect(currentBlock('teto').key).toEqual([{ part: 'cliente_id', variable: 'codigo_cliente' }]);
    });

    it('a regra de atualização (update)', async () => {
      simulateApi();
      const { user } = renderState();
      const rule = screen.getByRole('textbox', { name: 'Regra de atualização de Orçamento' });
      await user.clear(rule);
      await user.type(rule, 'estado - pontos');
      expect(currentBlock().update).toBe('estado - pontos');
    });

    it('as saídas (outputs): nome, tipo, casas, fórmula, incluir e remover', async () => {
      simulateApi();
      const { user } = renderState();
      const name = screen.getByRole('textbox', { name: scoped('Nome', 'orcamento_restante') });
      await user.clear(name);
      await user.type(name, 'saldo');
      expect(currentBlock().outputs[1]!.name).toBe('saldo');

      const formula = screen.getByRole('textbox', { name: 'Fórmula de saldo' });
      await user.clear(formula);
      await user.type(formula, 'estado_depois * 2');
      expect(currentBlock().outputs[1]!.expression).toBe('estado_depois * 2');

      const places = screen.getByRole('textbox', { name: scoped('Casas decimais', 'saldo') });
      await user.clear(places);
      await user.type(places, '4');
      expect(currentBlock().outputs[1]!.scale).toBe(4);

      await choose(user, scoped('Tipo', 'saldo'), 'Inteiro');
      expect(currentBlock().outputs[1]).toEqual({ name: 'saldo', type: 'integer', expression: 'estado_depois * 2' });

      await user.click(screen.getByRole('button', { name: 'Incluir saída' }));
      expect(currentBlock().outputs[2]).toEqual({ name: 'saida_1', type: 'decimal', scale: 2, expression: '' });

      await user.click(screen.getByRole('button', { name: 'Remover saída (pontos_concedidos)' }));
      expect(currentBlock().outputs.map((output) => output.name)).toEqual(['saldo', 'saida_1']);
    });

    it('avisa o nome de saída que já é uma variável do workflow', async () => {
      simulateApi();
      const { user } = renderState();
      const name = screen.getByRole('textbox', { name: scoped('Nome', 'orcamento_restante') });
      await user.clear(name);
      await user.type(name, 'pontos');
      expect(screen.getByRole('textbox', { name: scoped('Nome', 'pontos') })).toHaveAccessibleDescription(/Já existe uma variável com este nome/);
    });

    it('não deixa remover a única saída', async () => {
      simulateApi();
      renderState({ id: 'teto' });
      const remove = screen.getByRole('button', { name: 'Remover saída (teto_depois)' });
      expect(remove).toHaveAttribute('aria-disabled', 'true');
      expect(remove).toHaveAccessibleDescription('O bloco precisa de pelo menos uma saída.');
    });

    it('o arredondamento (rounding_mode)', async () => {
      simulateApi();
      const { user } = renderState();
      await choose(user, scoped('Modo de arredondamento'), 'Meio para o par');
      expect(currentBlock().rounding_mode).toBe('half_even');
      await choose(user, scoped('Modo de arredondamento'), 'Herdar do workflow');
      expect(currentBlock().rounding_mode).toBeNull();
    });
  });

  describe('problemas no campo, pelo path', () => {
    it.each([
      ['unknown_state', 'O estado não existe mais neste tenant.'],
      ['state_from_other_workflow', 'O estado Orçamento da campanha é do workflow Outro. Neste épico, cada estado é usado por um só workflow.'],
      ['duplicate_state', 'O estado já é usado pelo bloco Teto.'],
    ] as const)('%s no campo Estado', async (code, message) => {
      simulateApi();
      renderState({ draft: stateDraft(undefined, { problems: [problem(code, message, 'root.nodes[1].state_id', 'orcamento')] }) });
      expect(await stateSelect()).toHaveAccessibleDescription(message);
    });

    it('state_key_mismatch na Chave', async () => {
      const message = 'A chave de Teto não é a do estado Teto por cliente.';
      simulateApi();
      renderState({ id: 'teto', draft: stateDraft(undefined, { problems: [problem('state_key_mismatch', message, 'root.nodes[2].key', 'teto')] }) });
      await stateSelect();
      expect(within(screen.getByRole('group', { name: 'Chave' })).getByText(message)).toBeInTheDocument();
    });

    it('state_key_type_mismatch na variável da parte', async () => {
      const message = 'A chave de Teto não fecha: cliente_nome é texto, mas a parte cliente_id do estado Teto por cliente é inteiro.';
      simulateApi();
      renderState({
        id: 'teto',
        draft: stateDraft([orcamentoBlock(), tetoBlock({ key: [{ part: 'cliente_id', variable: 'cliente_nome' }] })], {
          problems: [problem('state_key_type_mismatch', message, 'root.nodes[2].key[0].variable', 'teto')],
        }),
      });
      await stateSelect();
      const variable = screen.getByRole('combobox', { name: 'Variável (cliente_id)' });
      expect(variable).toHaveTextContent('cliente_nome');
      expect(variable).toHaveAccessibleDescription(new RegExp(message.replace(/[.()]/g, '\\$&')));
    });

    it.each([
      ['state_symbol_shadows_variable', 'root.nodes[1].update', 'Regra de atualização de Orçamento', 'A variável estado esconde o valor do estado. Renomeie a variável.'],
      ['state_update_uses_state', 'root.nodes[1].update', 'Regra de atualização de Orçamento', 'A regra de Orçamento usa teto_depois, que vem do bloco de Estado Teto.'],
      ['state_symbol_not_allowed', 'root.nodes[1].outputs[1].expression', 'Fórmula de orcamento_restante', 'Na regra de atualização, use estado. Nas saídas, use estado_antes e estado_depois.'],
    ] as const)('%s na fórmula', async (code, path, field, message) => {
      simulateApi();
      renderState({ draft: stateDraft(undefined, { problems: [problem(code, message, path, 'orcamento')] }) });
      expect(within(screen.getByRole('textbox', { name: field }).parentElement!).getByText(message)).toBeInTheDocument();
    });

    it('state_outside_root no topo do painel', async () => {
      const message = 'O bloco Orçamento está no grupo Pontuação. O bloco de Estado só vale fora dos grupos.';
      simulateApi();
      renderState({ draft: stateDraft(undefined, { problems: [problem('state_outside_root', message, 'root.nodes[1].type', 'orcamento')] }) });
      expect(within(screen.getByRole('list', { name: 'Problemas' })).getByText(message)).toBeInTheDocument();
    });

    it('o estado que não está entre os do workflow aparece como tal', async () => {
      simulateApi({ states: [TETO] });
      renderState();
      expect(await stateSelect()).toHaveTextContent('Estado fora do workflow');
      expect(screen.getByText('O estado deste bloco não está entre os estados do workflow.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Editar estado/ })).not.toBeInTheDocument();
    });
  });

  describe('estado do workflow', () => {
    it('"Editar estado" abre o diálogo com o estado do bloco', async () => {
      simulateApi();
      const { user } = renderState();
      await user.click(await screen.findByRole('button', { name: 'Editar estado (Orçamento da campanha)' }));
      const dialog = await screen.findByRole('dialog', { name: 'Editar estado' });
      expect(within(dialog).getByRole('textbox', { name: 'Nome' })).toHaveValue('Orçamento da campanha');
    });

    it('"Novo estado…" cria um estado e liga o bloco a ele', async () => {
      simulateApi();
      const { user } = renderState({ draft: stateDraft([orcamentoBlock()]) });
      await choose(user, await stateSelect().then(() => scoped('Estado')), 'Novo estado…');
      const dialog = await screen.findByRole('dialog', { name: 'Novo estado' });
      await user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Reserva');
      await user.type(within(dialog).getByRole('textbox', { name: 'Valor' }), '10');
      await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(currentBlock().state_id).toBe('8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a03'));
    });

    it('"Abrir estado" leva à tela do estado, só com states.view', async () => {
      simulateApi();
      const onOpenState = vi.fn();
      const { user } = renderState({ onOpenState });
      await user.click(await screen.findByRole('button', { name: 'Abrir estado' }));
      expect(onOpenState).toHaveBeenCalledWith(ORCAMENTO.id);
    });

    it('sem states.view, não há "Abrir estado"', async () => {
      simulateApi({ permissions: ['workflows.view', 'workflows.edit'] });
      renderState({ onOpenState: vi.fn() });
      await screen.findByRole('button', { name: 'Editar estado (Orçamento da campanha)' });
      expect(screen.queryByRole('button', { name: 'Abrir estado' })).not.toBeInTheDocument();
    });
  });

  it('só leitura: tudo desabilitado com o motivo, sem Novo estado nem Editar estado', async () => {
    simulateApi({ permissions: ['workflows.view', 'states.view'] });
    const { user } = renderState({ id: 'teto', readOnly: true, onOpenState: vi.fn() });

    expect(screen.getAllByText('Você não tem permissão para editar este workflow')[0]).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: scoped('Nome do bloco') })).toBeDisabled();
    const state = await stateSelect();
    expect(state).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Variável (cliente_id)' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Regra de atualização de Teto' })).toHaveAttribute('readonly');
    expect(screen.getByRole('textbox', { name: 'Fórmula de teto_depois' })).toHaveAttribute('readonly');
    expect(screen.getByRole('textbox', { name: scoped('Nome', 'teto_depois') })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: scoped('Modo de arredondamento') })).toBeDisabled();
    const add = screen.getByRole('button', { name: 'Incluir saída' });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    expect(add).toHaveAccessibleDescription('Você não tem permissão para editar este workflow');
    expect(screen.queryByRole('button', { name: /^Editar estado/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir estado' })).toBeInTheDocument();
    await user.click(state);
    expect(screen.queryByRole('option', { name: 'Novo estado…' })).not.toBeInTheDocument();
  });
});
