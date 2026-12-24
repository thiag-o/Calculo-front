import { cleanup, screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentDefinition, exampleDraft, problem, renderPanel, simulateApi } from '../properties.test-support';

vi.mock('../../../formula', () => ({ FormulaEditor: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function choose(user: UserEvent, label: string, option: string) {
  await user.click(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('Propriedades do workflow', () => {
  it('com nada selecionado, mostra a política de erro e o arredondamento padrão', () => {
    simulateApi();
    renderPanel();

    expect(screen.getByRole('heading', { name: 'Workflow' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Política de erro' })).toHaveTextContent('Gerar erro');
    const rounding = screen.getByRole('group', { name: 'Arredondamento padrão' });
    expect(within(rounding).getByRole('textbox', { name: 'Casas decimais' })).toHaveValue('2');
    expect(within(rounding).getByRole('combobox', { name: 'Modo de arredondamento' })).toHaveTextContent('Meio para cima');
  });

  it('cada mudança vai para o rascunho; o workflow não tem "Herdar do workflow"', async () => {
    simulateApi();
    const { user } = renderPanel();

    await user.click(screen.getByRole('combobox', { name: 'Política de erro' }));
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual([
      'Gerar erro',
      'Deixar vazio com aviso',
      'Usar valor padrão',
    ]);
    await user.click(screen.getByRole('option', { name: 'Usar valor padrão' }));
    expect(currentDefinition().settings.error_policy).toBe('default_value');

    await choose(user, 'Modo de arredondamento', 'Meio para o par');
    const scale = screen.getByRole('textbox', { name: 'Casas decimais' });
    await user.tripleClick(scale);
    await user.paste('4');
    expect(currentDefinition().settings).toEqual({ error_policy: 'default_value', rounding: { scale: 4, mode: 'half_even' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' });

    await user.tripleClick(scale);
    await user.paste('x');
    expect(scale).toHaveAccessibleDescription(expect.stringContaining('Use um número inteiro de 0 a 18.'));
    expect(currentDefinition().settings.rounding.scale).toBe(4);
  });

  it('mostra o problema no campo do seu path e os do workflow sem campo no topo', async () => {
    simulateApi();
    const draft = exampleDraft({
      problems: [
        problem('invalid_constant', 'As casas vão de 0 a 18.', 'settings.rounding.scale'),
        problem('cycle', 'Ciclo: a → b → a.', null),
      ],
    });
    renderPanel({ draft, item: { type: 'workflow' }, field: 'settings.rounding.scale' });

    const scale = screen.getByRole('textbox', { name: 'Casas decimais' });
    expect(scale).toHaveAccessibleDescription(expect.stringContaining('As casas vão de 0 a 18.'));
    expect(within(screen.getByRole('list', { name: 'Problemas' })).getByText('Ciclo: a → b → a.')).toBeInTheDocument();
    await waitFor(() => expect(scale).toHaveFocus());
  });

  it('só leitura: tudo desabilitado, com o motivo', () => {
    simulateApi();
    renderPanel({ readOnly: true });

    const reason = 'Você não tem permissão para editar este workflow';
    expect(screen.getByText(reason, { selector: 'p > span' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Casas decimais' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Casas decimais' })).toHaveAccessibleDescription(expect.stringContaining(reason));
    expect(screen.getByRole('combobox', { name: 'Política de erro' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Modo de arredondamento' })).toBeDisabled();
  });
});

describe('Propriedades do workflow: Dependências', () => {
  it('a seção Dependências vem depois de Parâmetros, e não aparece na função', () => {
    simulateApi();
    const { unmount } = renderPanel();

    const parameters = screen.getByRole('group', { name: 'Parâmetros' });
    const dependencies = screen.getByRole('group', { name: 'Dependências' });
    expect(parameters.compareDocumentPosition(dependencies) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    unmount();
    const draft = exampleDraft();
    draft.definition = { ...draft.definition, kind: 'function' };
    renderPanel({ draft });
    expect(screen.queryByRole('group', { name: 'Dependências' })).not.toBeInTheDocument();
  });
});

const CAMPAIGN_ID = '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const NOTA = '10000000-0000-5000-8000-000000000001';

describe('Propriedades do workflow: fonte do lote sobre um resultado', () => {
  it('cria a fonte do lote pela dependência, sem escolher um dataset antes, num desfazer só', async () => {
    const draft = exampleDraft();
    draft.definition = {
      ...draft.definition,
      schema_version: 8,
      dependencies: [{ alias: 'campanha', workflow_id: CAMPAIGN_ID, version: 1, parameters: [] }],
      root: { ...draft.definition.root, inputs: [], nodes: [], output: { fields: [] } },
    };
    simulateApi();
    const fetched = globalThis.fetch;
    vi.stubGlobal('fetch', async (request: Request) =>
      new URL(request.url).pathname.endsWith('/result-interface')
        ? new Response(
            JSON.stringify({
              workflow_id: CAMPAIGN_ID,
              workflow_name: 'Campanha de referência',
              version: 1,
              parameters: [],
              columns: [{ variable_id: NOTA, name: 'nota_id', origin: 'key', type: 'integer', scale: null }],
            }),
            { headers: { 'Content-Type': 'application/json' } },
          )
        : fetched(request),
    );
    const { user } = renderPanel({ draft });

    await user.click(screen.getByRole('radio', { name: 'Fonte do lote' }));
    expect(currentDefinition().root.batch_source).toBeNull();
    const datasetNote = 'Escolha o dataset dos registros. As entradas declaradas saem quando você escolher.';
    const resultNote = 'Escolha o resultado dos registros. As entradas declaradas saem quando você escolher.';
    expect(screen.getByText(datasetNote)).toBeVisible();
    await user.click(screen.getByRole('radio', { name: 'Resultado de workflow' }));
    expect(screen.getByText(resultNote)).toBeVisible();
    expect(screen.queryByText(datasetNote)).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Dataset' }));
    expect(screen.getByText(datasetNote)).toBeVisible();
    await user.click(screen.getByRole('radio', { name: 'Resultado de workflow' }));
    await choose(user, 'Dependência', 'campanha · v1');

    await waitFor(() =>
      expect(currentDefinition().root.batch_source).toEqual({
        dataset_id: null,
        dependency: 'campanha',
        key: ['nota_id'],
        filters: [],
        order_by: [],
        outputs: [{ variable_id: NOTA, name: 'nota_id' }],
      }),
    );
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Dependência' })).toHaveFocus());
    expect(screen.getByText('Cada linha do resultado é um registro do lote.')).toBeVisible();
    expect(screen.queryByText('Cada linha do dataset é um registro do lote.')).not.toBeInTheDocument();
  });
});
