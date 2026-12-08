import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StateDialog } from './StateDialog';
import {
  CAMPANHAS,
  CAMPANHA_ID,
  CLIENTES,
  CLIENTE_ID,
  TETO_INICIAL,
  CREATE_ROUTE,
  ORCAMENTO,
  ORCAMENTO_TOTAL,
  TETO,
  choose,
  renderState,
  simulateApi,
} from './states.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderDialog(state?: typeof ORCAMENTO) {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const rendered = renderState({ id: null, extra: <StateDialog state={state} onSaved={onSaved} onClose={onClose} /> });
  return { ...rendered, onSaved, onClose };
}

function dialog() {
  return screen.getByRole('dialog');
}

describe('Novo estado', () => {
  it('cria um estado global com o valor inicial de um dataset, no formato do contrato', async () => {
    const api = simulateApi();
    const { user, onSaved } = renderDialog();

    expect(within(dialog()).getByRole('heading', { name: 'Novo estado' })).toBeInTheDocument();
    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome' }), 'Orçamento da campanha');
    expect(within(dialog()).getByRole('combobox', { name: 'Tipo' })).toHaveTextContent('Decimal');
    expect(within(dialog()).getByRole('textbox', { name: 'Casas decimais' })).toHaveValue('2');
    expect(within(dialog()).getByRole('radio', { name: 'Global' })).toBeChecked();
    expect(within(dialog()).getByText('O valor inicial só vale enquanto o estado (ou a chave) ainda não tem valor.')).toBeInTheDocument();

    await user.click(within(dialog()).getByRole('radio', { name: 'De um dataset' }));
    await user.click(await within(dialog()).findByRole('button', { name: /campanha\.campanhas/ }));
    // Only the variables of the state's type serve the value.
    await user.click(await within(dialog()).findByRole('combobox', { name: 'Variável do valor' }));
    expect(screen.queryByRole('option', { name: 'nome · Texto' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'orcamento_total · Decimal' }));

    await user.click(within(dialog()).getByRole('button', { name: 'Incluir filtro' }));
    await user.type(within(dialog()).getByRole('textbox', { name: /^Valor/ }), '1');
    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.bodies(CREATE_ROUTE)).toEqual([
      {
        name: 'Orçamento da campanha',
        description: null,
        value_type: 'decimal',
        scale: 2,
        key: [],
        initial_value: {
          kind: 'dataset',
          dataset_id: CAMPANHAS,
          variable_id: ORCAMENTO_TOTAL,
          key_variable_ids: [],
          filters: [{ variable_id: CAMPANHA_ID, operator: '=', values: ['1'] }],
        },
      },
    ]);
    expect(onSaved.mock.calls[0]![0]).toMatchObject({ name: 'Orçamento da campanha' });
  });

  it('cria um estado por chave com o valor fixo 200,00, enviado como "200.00"', async () => {
    const api = simulateApi();
    const { user, onSaved } = renderDialog();

    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome' }), 'Teto por cliente');
    await user.click(within(dialog()).getByRole('radio', { name: 'Por chave' }));
    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome da parte (parte 1)' }), 'cliente_id');
    await choose(user, 'Tipo da parte (parte 1)', 'Inteiro');
    await user.type(within(dialog()).getByRole('textbox', { name: 'Valor' }), '200,00');
    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.bodies(CREATE_ROUTE)).toEqual([
      {
        name: 'Teto por cliente',
        description: null,
        value_type: 'decimal',
        scale: 2,
        key: [{ name: 'cliente_id', type: 'integer', scale: null }],
        initial_value: { kind: 'fixed', value: '200.00' },
      },
    ]);
  });

  it('recusa 200,001 num estado de 2 casas, sem arredondar e sem enviar', async () => {
    const api = simulateApi();
    const { user, onSaved } = renderDialog();

    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome' }), 'Teto por cliente');
    await user.type(within(dialog()).getByRole('textbox', { name: 'Valor' }), '200,001');
    expect(within(dialog()).getByRole('textbox', { name: 'Valor' })).toHaveAccessibleDescription(/Use no máximo 2 casas decimais\./);
    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));

    expect(within(dialog()).getByRole('textbox', { name: 'Valor' })).toHaveValue('200,001');
    expect(api.bodies(CREATE_ROUTE)).toEqual([]);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('diz o que falta ao salvar sem nome, sem valor e com a parte sem nome', async () => {
    const api = simulateApi();
    const { user } = renderDialog();

    await user.click(within(dialog()).getByRole('radio', { name: 'Por chave' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));

    expect(within(dialog()).getByRole('textbox', { name: 'Nome' })).toHaveAccessibleDescription('Informe o nome do estado.');
    expect(within(dialog()).getByRole('textbox', { name: 'Valor' })).toHaveAccessibleDescription(/Informe o valor inicial\./);
    expect(within(dialog()).getByRole('textbox', { name: 'Nome da parte (parte 1)' })).toHaveAccessibleDescription(/letras minúsculas sem acento/);
    expect(api.bodies(CREATE_ROUTE)).toEqual([]);
  });

  it('mostra o nome repetido (409 state_name_taken) no campo Nome', async () => {
    simulateApi({ create: () => ({ status: 409, code: 'state_name_taken', detail: 'Já existe um estado com esse nome.' }) });
    const { user, onSaved } = renderDialog();

    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome' }), 'Orçamento da campanha');
    await user.type(within(dialog()).getByRole('textbox', { name: 'Valor' }), '1.000,00');
    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(within(dialog()).getByRole('textbox', { name: 'Nome' })).toHaveAccessibleDescription('Já existe um estado com esse nome.'));
    expect(onSaved).not.toHaveBeenCalled();
    // The error is about what was sent: a new name takes it away.
    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome' }), ' 2');
    expect(within(dialog()).getByRole('textbox', { name: 'Nome' })).not.toHaveAccessibleDescription('Já existe um estado com esse nome.');
  });

  it('409 workflow_busy: diz a mensagem na nota, mantém o que foi digitado e deixa tentar de novo', async () => {
    let attempt = 0;
    simulateApi({
      create: () => {
        attempt += 1;
        return { status: 409, code: 'workflow_busy', detail: 'O workflow está em uso por outra operação. Tente de novo em instantes.' };
      },
    });
    const { user, onSaved } = renderDialog();

    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome' }), 'Orçamento da campanha');
    await user.type(within(dialog()).getByRole('textbox', { name: 'Valor' }), '1.000,00');
    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));

    expect(await within(dialog()).findByText('O workflow está em uso por outra operação. Tente de novo em instantes.')).toBeInTheDocument();
    expect(within(dialog()).getByRole('textbox', { name: 'Nome' })).toHaveValue('Orçamento da campanha');
    expect(within(dialog()).getByRole('textbox', { name: 'Valor' })).toHaveValue('1.000,00');
    expect(within(dialog()).getByRole('button', { name: 'Salvar' })).toBeEnabled();
    expect(onSaved).not.toHaveBeenCalled();

    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(attempt).toBe(2));
  });

  it('404 not_found (o workflow foi apagado no meio): diz a mensagem na nota, sem fechar o diálogo', async () => {
    simulateApi({ create: () => ({ status: 404, code: 'not_found', detail: 'Este workflow não existe mais.' }) });
    const { user, onSaved } = renderDialog();

    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome' }), 'Orçamento da campanha');
    await user.type(within(dialog()).getByRole('textbox', { name: 'Valor' }), '1.000,00');
    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));

    expect(await within(dialog()).findByText('Este workflow não existe mais.')).toBeInTheDocument();
    expect(within(dialog()).getByRole('textbox', { name: 'Nome' })).toHaveValue('Orçamento da campanha');
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('mostra o erro de um campo do valor inicial (422) junto do campo', async () => {
    simulateApi({
      create: () => ({ status: 422, code: 'invalid_data', detail: 'Dados inválidos.', fields: { 'initial_value.value': 'O valor não cabe no tipo do estado.' } }),
    });
    const { user } = renderDialog();

    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome' }), 'Teto');
    await user.type(within(dialog()).getByRole('textbox', { name: 'Valor' }), '5');
    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(within(dialog()).getByRole('textbox', { name: 'Valor' })).toHaveAccessibleDescription(/O valor não cabe no tipo do estado\./));
  });

  it('mostra na nota o erro de um campo que não está na tela (value_type num estado de texto)', async () => {
    simulateApi({
      create: () => ({ status: 422, code: 'invalid_data', detail: 'Dados inválidos.', fields: { value_type: 'O tipo não é aceito.' } }),
    });
    const { user } = renderDialog();

    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome' }), 'Categoria');
    await choose(user, 'Tipo', 'Texto');
    expect(within(dialog()).queryByRole('textbox', { name: 'Casas decimais' })).not.toBeInTheDocument();
    await user.type(within(dialog()).getByRole('textbox', { name: 'Valor' }), 'A');
    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));

    expect(await within(dialog()).findByText('O tipo não é aceito.')).toBeInTheDocument();
  });

  it('a variável que deixa de servir (as casas ou o tipo da parte mudaram) é desmarcada e não vai para a API', async () => {
    const api = simulateApi();
    const { user } = renderDialog();

    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome' }), 'Teto');
    await user.click(within(dialog()).getByRole('radio', { name: 'Por chave' }));
    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome da parte (parte 1)' }), 'cliente_id');
    await choose(user, 'Tipo da parte (parte 1)', 'Inteiro');
    await user.click(within(dialog()).getByRole('radio', { name: 'De um dataset' }));
    await user.click(await within(dialog()).findByRole('button', { name: /campanha\.clientes/ }));
    await choose(user, await within(dialog()).findByRole('combobox', { name: 'Variável do valor' }).then(() => 'Variável do valor'), 'teto · Decimal');
    await choose(user, 'Variável de cliente_id', 'cliente_id · Inteiro');

    // 1 place: the decimal of 2 places no longer serves.
    const places = within(dialog()).getByRole('textbox', { name: 'Casas decimais' });
    await user.clear(places);
    await user.type(places, '1');
    await waitFor(() => expect(within(dialog()).getByRole('combobox', { name: 'Variável do valor' })).toHaveTextContent('Escolha a variável'));
    // A text part: the integer variable no longer serves.
    await choose(user, 'Tipo da parte (parte 1)', 'Texto');
    await waitFor(() => expect(within(dialog()).getByRole('combobox', { name: 'Variável de cliente_id' })).toHaveTextContent('Nenhuma variável deste tipo'));

    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));
    expect(within(dialog()).getByRole('combobox', { name: 'Variável do valor' })).toHaveAccessibleDescription(/Escolha a variável do valor\./);
    expect(api.bodies(CREATE_ROUTE)).toEqual([]);
  });

  it('a variável da parte escolhida para outro tipo de parte é limpa: voltar ao tipo antigo pede a variável de novo', async () => {
    simulateApi();
    const { user } = renderDialog();

    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome' }), 'Teto');
    await user.click(within(dialog()).getByRole('radio', { name: 'Por chave' }));
    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome da parte (parte 1)' }), 'cliente_id');
    await choose(user, 'Tipo da parte (parte 1)', 'Inteiro');
    await user.click(within(dialog()).getByRole('radio', { name: 'De um dataset' }));
    await user.click(await within(dialog()).findByRole('button', { name: /campanha\.clientes/ }));
    await within(dialog()).findByRole('combobox', { name: 'Variável de cliente_id' });
    await choose(user, 'Variável de cliente_id', 'cliente_id · Inteiro');
    expect(within(dialog()).getByRole('combobox', { name: 'Variável de cliente_id' })).toHaveTextContent('cliente_id · Inteiro');

    await choose(user, 'Tipo da parte (parte 1)', 'Texto');
    await choose(user, 'Tipo da parte (parte 1)', 'Inteiro');
    expect(within(dialog()).getByRole('combobox', { name: 'Variável de cliente_id' })).toHaveTextContent('Escolha a variável');
  });

  it('o 422 de initial_value.key_variable_ids[0] vai para o campo da parte quando as variáveis carregaram, e para a nota quando não', async () => {
    const keyed = {
      ...TETO,
      initial_value: { kind: 'dataset' as const, dataset_id: CLIENTES, variable_id: TETO_INICIAL, key_variable_ids: [CLIENTE_ID], filters: [] },
    };
    const refused = () => ({
      status: 422,
      code: 'invalid_data',
      detail: 'Dados inválidos.',
      fields: { 'initial_value.key_variable_ids[0]': 'A variável não é do tipo da parte.' },
    });

    simulateApi({ updateState: refused });
    const loaded = renderDialog(keyed);
    await within(dialog()).findByRole('combobox', { name: 'Variável de cliente_id' });
    await loaded.user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(within(dialog()).getByRole('combobox', { name: 'Variável de cliente_id' })).toHaveAccessibleDescription('A variável não é do tipo da parte.'));
    cleanup();

    simulateApi({ updateState: refused, variablesFail: true });
    const notLoaded = renderDialog(keyed);
    await within(dialog()).findByText(/Não foi possível carregar as variáveis do dataset/);
    await notLoaded.user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));
    const note = await within(dialog()).findByText('A variável não é do tipo da parte.');
    expect(note.closest('.fc-state-form-note')).not.toBeNull();
  });

  it('o 409 de nome repetido tira a nota do erro anterior', async () => {
    let attempt = 0;
    simulateApi({
      create: () => {
        attempt += 1;
        return attempt === 1
          ? { status: 422, code: 'invalid_data', detail: 'Dados inválidos.', fields: { value_type: 'O tipo não é aceito.' } }
          : { status: 409, code: 'state_name_taken', detail: 'Já existe um estado com esse nome.' };
      },
    });
    const { user } = renderDialog();

    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome' }), 'Categoria');
    await choose(user, 'Tipo', 'Texto');
    await user.type(within(dialog()).getByRole('textbox', { name: 'Valor' }), 'A');
    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));
    expect(await within(dialog()).findByText('O tipo não é aceito.')).toBeInTheDocument();

    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(within(dialog()).getByRole('textbox', { name: 'Nome' })).toHaveAccessibleDescription('Já existe um estado com esse nome.'));
    expect(within(dialog()).queryByText('O tipo não é aceito.')).not.toBeInTheDocument();
  });

  it('salvando, o Salvar fica ocupado e não envia de novo, e Enter não deixa o foco se perder: ele fica em Salvar', async () => {
    const api = simulateApi({ create: () => 'pending' });
    const { user } = renderDialog();

    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome' }), 'Teto');
    await user.type(within(dialog()).getByRole('textbox', { name: 'Valor' }), '5');
    // Enter in the field submits the form (user-event does not do it for a button outside the form: the same event, by hand).
    fireEvent.submit(within(dialog()).getByRole('textbox', { name: 'Valor' }).closest('form')!);

    const save = within(dialog()).getByRole('button', { name: 'Salvar' });
    await waitFor(() => expect(save).toHaveAttribute('aria-busy', 'true'));
    expect(save).toHaveFocus();
    await user.click(save);
    expect(api.bodies(CREATE_ROUTE)).toHaveLength(1);
  });

  it('no 422 o foco volta ao campo com erro; no erro sem campo, à nota', async () => {
    let attempt = 0;
    simulateApi({
      create: () => {
        attempt += 1;
        return {
          status: 422,
          code: 'invalid_data',
          detail: 'Dados inválidos.',
          fields: attempt === 1 ? { 'initial_value.value': 'O valor não cabe no tipo do estado.' } : ({ description: 'A descrição não é aceita.' } as Record<string, string>),
        };
      },
    });
    const { user } = renderDialog();

    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome' }), 'Teto');
    await user.type(within(dialog()).getByRole('textbox', { name: 'Valor' }), '5');
    fireEvent.submit(within(dialog()).getByRole('textbox', { name: 'Valor' }).closest('form')!);
    await waitFor(() => expect(within(dialog()).getByRole('textbox', { name: 'Valor' })).toHaveFocus());
    expect(within(dialog()).getByRole('textbox', { name: 'Valor' })).toHaveAccessibleDescription(/O valor não cabe no tipo do estado\./);

    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));
    const note = (await within(dialog()).findByText('A descrição não é aceita.')).closest<HTMLElement>('.fc-state-form-note')!;
    await waitFor(() => expect(note).toHaveFocus());
  });

  it('fica aberto enquanto salva: Cancelar fica desabilitado com o motivo', async () => {
    simulateApi({ create: () => 'pending' });
    const { user, onClose } = renderDialog();

    await user.type(within(dialog()).getByRole('textbox', { name: 'Nome' }), 'Teto');
    await user.type(within(dialog()).getByRole('textbox', { name: 'Valor' }), '5');
    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));

    const cancel = await within(dialog()).findByRole('button', { name: 'Cancelar' });
    await waitFor(() => expect(cancel).toHaveAttribute('aria-disabled', 'true'));
    // Nothing changes what is being sent.
    expect(within(dialog()).getByRole('textbox', { name: 'Nome' })).toBeDisabled();
    expect(within(dialog()).getByRole('textbox', { name: 'Valor' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(dialog()).toBeInTheDocument();
  });
});

describe('Editar estado', () => {
  it('mostra o tipo e a chave só para leitura e envia o nome, a descrição e o valor inicial pelo PUT', async () => {
    const api = simulateApi();
    const { user, onSaved } = renderDialog(TETO);

    expect(within(dialog()).getByRole('heading', { name: 'Editar estado' })).toBeInTheDocument();
    expect(within(dialog()).getByText('Decimal, 2 casas')).toBeInTheDocument();
    expect(within(dialog()).getByText('Por chave: cliente_id')).toBeInTheDocument();
    expect(within(dialog()).getByText('Para mudar o tipo ou a chave, crie outro estado.')).toBeInTheDocument();
    expect(within(dialog()).queryByRole('combobox', { name: 'Tipo' })).not.toBeInTheDocument();
    expect(within(dialog()).queryByRole('radio', { name: 'Por chave' })).not.toBeInTheDocument();
    expect(within(dialog()).getByRole('textbox', { name: 'Valor' })).toHaveValue('200,00');

    await user.clear(within(dialog()).getByRole('textbox', { name: 'Valor' }));
    await user.type(within(dialog()).getByRole('textbox', { name: 'Valor' }), '250,50');
    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.bodies(`PUT /v1/states/${TETO.id}`)).toEqual([
      { name: 'Teto por cliente', description: 'Pontos que cada cliente ainda pode ganhar na campanha.', initial_value: { kind: 'fixed', value: '250.50' } },
    ]);
  });

  it('mostra na nota o erro da chave, que na edição só aparece como texto', async () => {
    simulateApi({
      updateState: () => ({ status: 422, code: 'invalid_data', detail: 'Dados inválidos.', fields: { 'key[0].name': 'A chave não muda depois de criada.' } }),
    });
    const { user } = renderDialog(TETO);

    await user.click(within(dialog()).getByRole('button', { name: 'Salvar' }));
    expect(await within(dialog()).findByText('A chave não muda depois de criada.')).toBeInTheDocument();
  });

  it('abre o estado de dataset com o dataset, a variável e o filtro que ele tem', async () => {
    simulateApi();
    renderDialog(ORCAMENTO);

    expect(await within(dialog()).findByText('campanha.campanhas')).toBeInTheDocument();
    expect(within(dialog()).getByRole('radio', { name: 'De um dataset' })).toBeChecked();
    expect(await within(dialog()).findByRole('combobox', { name: 'Variável do valor' })).toHaveTextContent('orcamento_total · Decimal');
    expect(within(dialog()).getByRole('textbox', { name: /^Valor/ })).toHaveValue('1');
  });
});
