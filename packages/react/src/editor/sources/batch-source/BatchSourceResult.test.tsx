import { notifyManager, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../../api';
import {
  ITEMS_DATASET,
  currentDefinition,
  exampleBatchSource,
  exampleDraft,
  problem,
  renderWithDraft,
  simulateApi,
  type CatalogAnswers,
} from './batch-source.test-support';
import { useDraftEditor } from '../../draft';
import { BatchSourceBar } from './BatchSourceBar';
import { NewBatchSourceOrigin } from './BatchSourceOrigin';
import { BatchSourceProperties } from './BatchSourceProperties';

vi.mock('../../../formula', () => ({ FormulaEditor: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SLOW = { timeout: 4000 };
const WORKFLOW_A = '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const NOTA = '10000000-0000-5000-8000-000000000001';
const ITEM = '10000000-0000-5000-8000-000000000002';
const PONTOS = '10000000-0000-5000-8000-000000000003';
const NOTA_OUTPUT = '10000000-0000-5000-8000-000000000004';

/** The interface of the v1 of the origin, with the outputs before the key and a name in both. */
const INTERFACE: Schemas['ResultInterface'] = {
  workflow_id: WORKFLOW_A,
  workflow_name: 'Campanha de referência',
  version: 1,
  parameters: [],
  columns: [
    { variable_id: PONTOS, name: 'pontos', origin: 'output', type: 'decimal', scale: 2 },
    { variable_id: NOTA, name: 'nota_id', origin: 'key', type: 'integer', scale: null },
    { variable_id: ITEM, name: 'item_seq', origin: 'key', type: 'integer', scale: null },
    { variable_id: NOTA_OUTPUT, name: 'nota_id', origin: 'output', type: 'boolean', scale: null },
  ],
};

const USAGE = (alias: string): Schemas['DependencyUsage'] => ({
  alias,
  workflow_id: WORKFLOW_A,
  workflow_name: 'Campanha de referência',
  version: 1,
  latest_version: 1,
  newer_available: false,
});

interface Setup {
  source?: Schemas['BatchSource'];
  aliases?: string[];
  version?: number | null;
  problems?: Schemas['WorkflowProblem'][];
}

function draft({ source = exampleBatchSource(), aliases = ['campanha'], version = 1, problems = [] }: Setup = {}) {
  const result = exampleDraft({ batchSource: source, problems });
  result.definition = {
    ...result.definition,
    schema_version: 8,
    dependencies: aliases.map((alias) => ({ alias, workflow_id: WORKFLOW_A, version, parameters: [] })),
  };
  result.workflow_dependencies = aliases.map(USAGE);
  return result;
}

const EMPTY: Schemas['BatchSource'] = { dataset_id: ITEMS_DATASET.id, key: [], filters: [], order_by: [], outputs: [] };
const ON_RESULT: Schemas['BatchSource'] = {
  dataset_id: null,
  dependency: 'campanha',
  key: ['nota_id', 'item_seq'],
  filters: [],
  order_by: [],
  outputs: [
    { variable_id: NOTA, name: 'nota_id' },
    { variable_id: ITEM, name: 'item_seq' },
  ],
};

function open(setup: Setup = {}, answers: CatalogAnswers = {}) {
  const value = draft(setup);
  const api = simulateApi({
    result: INTERFACE,
    analysis: { problems: value.problems, workflow_dependencies: value.workflow_dependencies },
    ...answers,
  });
  return { api, value };
}

// The fieldset of the panel: a result also has a group "Chave do registro" among the variables brought.
const part = (name: string) => screen.getAllByRole('group', { name }).find((group) => group.tagName === 'FIELDSET')!;
const source = () => currentDefinition().root.batch_source!;

async function chooseDependency(user: ReturnType<typeof renderWithDraft>['user'], alias = 'campanha') {
  await user.click(screen.getByRole('radio', { name: 'Resultado de workflow' }));
  await user.click(screen.getByRole('combobox', { name: 'Dependência' }));
  await user.click(await screen.findByRole('option', { name: new RegExp(`^${alias} ·`) }));
}

async function confirm(user: ReturnType<typeof renderWithDraft>['user']) {
  const dialog = await screen.findByRole('dialog', { name: 'Trocar origem' });
  const button = () => within(dialog).getByRole('button', { name: 'Trocar origem' });
  await waitFor(() => expect(button()).not.toHaveAttribute('aria-disabled', 'true'), SLOW);
  await user.click(button());
}

describe('fonte do lote sobre o resultado de um workflow', () => {
  it('sem nada preenchido, troca sem perguntar, sugere a chave do registro na ordem dela e salva', async () => {
    const { api, value } = open({ source: EMPTY });
    const { user } = renderWithDraft(<BatchSourceProperties />, { draft: value });

    await chooseDependency(user);
    await waitFor(() => expect(source().dependency).toBe('campanha'), SLOW);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(source()).toEqual(ON_RESULT);
    const key = part('Chave do registro');
    expect(within(key).getByRole('checkbox', { name: 'nota_id' })).toBeChecked();
    expect(within(key).getByRole('checkbox', { name: 'item_seq' })).toBeChecked();
    await waitFor(() => expect(api.saved().at(-1)?.root.batch_source).toEqual(ON_RESULT), { timeout: 8000 });

    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(source()).toEqual(EMPTY);
  }, 20_000);

  it('com a fonte preenchida, pede a confirmação; cancelar não muda nada e um desfazer volta', async () => {
    const { value } = open();
    const { user } = renderWithDraft(<BatchSourceProperties />, { draft: value });

    await chooseDependency(user);
    const dialog = await screen.findByRole('dialog', { name: 'Trocar origem' });
    expect(dialog).toHaveAccessibleDescription(expect.stringContaining('5 variáveis trazidas, a chave, os filtros e a ordenação saem'));
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(source()).toEqual(exampleBatchSource());

    await chooseDependency(user);
    await confirm(user);
    expect(source()).toEqual(ON_RESULT);
    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(source()).toEqual(exampleBatchSource());
  });

  it('as colunas vêm em dois grupos, o nome repetido ganha outro nome e a coluna sumida fica listada', async () => {
    const { value } = open({
      source: { ...ON_RESULT, outputs: [...ON_RESULT.outputs, { variable_id: '10000000-0000-5000-8000-000000000009', name: 'bonus' }] },
    });
    const { user } = renderWithDraft(<BatchSourceProperties />, { draft: value });

    const variables = part('Variáveis trazidas');
    const outputs = await within(variables).findByRole('group', { name: 'Saídas' }, SLOW);
    const key = within(variables).getByRole('group', { name: 'Chave do registro' });
    expect(within(key).getAllByRole('checkbox')).toHaveLength(2);
    expect(within(outputs).getAllByRole('checkbox')).toHaveLength(2);
    expect(within(variables).getByRole('checkbox', { name: 'bonus coluna removida' })).toBeChecked();

    await user.click(within(outputs).getByRole('checkbox', { name: 'nota_id Booleano' }));
    expect(source().outputs.at(-1)).toEqual({ variable_id: NOTA_OUTPUT, name: 'nota_id_2' });
  });

  it('a ordem, a chave e os filtros usam as colunas do resultado', async () => {
    const seen: string[] = [];
    const { value } = open({ source: ON_RESULT });
    const { user } = renderWithDraft(
      <BatchSourceProperties
        renderFilters={({ variables }) => {
          seen.splice(0, seen.length, ...variables.map((variable) => `${variable.name}:${variable.type}`));
          return null;
        }}
      />,
      { draft: value },
    );

    await waitFor(() => expect(seen).toEqual(['nota_id:integer', 'item_seq:integer']), SLOW);
    await user.click(within(part('Ordenação')).getByRole('button', { name: 'Incluir critério' }));
    expect(source().order_by).toEqual([{ variable: 'nota_id', direction: 'asc' }]);
  });

  it('interface que falha: aviso com Tentar de novo, sem mexer na definição', async () => {
    const { value } = open({ source: EMPTY }, { resultFailures: 1 });
    const { user } = renderWithDraft(<BatchSourceProperties />, { draft: value });

    await chooseDependency(user);
    const alert = await screen.findByText('Não foi possível carregar as colunas do resultado.', undefined, SLOW);
    expect(alert).toBeInTheDocument();
    expect(source()).toEqual(EMPTY);

    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(source()).toEqual(ON_RESULT), SLOW);
  });

  it('de volta para um dataset, pede a confirmação', async () => {
    const { value } = open({ source: ON_RESULT });
    const { user } = renderWithDraft(<BatchSourceProperties />, { draft: value });

    await user.click(screen.getByRole('radio', { name: 'Dataset' }));
    await user.click(await screen.findByRole('button', { name: 'Itens de nota fiscal Tabela ou view' }, SLOW));
    await confirm(user);
    expect(source()).toEqual(EMPTY);
    expect(screen.getByRole('button', { name: 'Trocar dataset' })).toBeInTheDocument();
  });

  it('outro apelido do mesmo workflow não apaga nada', async () => {
    const { value } = open({ source: ON_RESULT, aliases: ['campanha', 'anterior'] });
    const { user } = renderWithDraft(<BatchSourceProperties />, { draft: value });

    await chooseDependency(user, 'anterior');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(source()).toEqual({ ...ON_RESULT, dependency: 'anterior' });
  });

  it('apelido sem versão: troca sem sugerir a chave e sem as seções de colunas', async () => {
    const { value } = open({ source: EMPTY, version: null });
    const { user } = renderWithDraft(<BatchSourceProperties />, { draft: value });

    await chooseDependency(user);
    await waitFor(() => expect(source().dependency).toBe('campanha'), SLOW);
    expect(source().key).toEqual([]);
    expect(screen.queryByRole('group', { name: 'Variáveis trazidas' })).not.toBeInTheDocument();
  });

  it('com a fonte preenchida, um apelido sem versão deixa Trocar origem desabilitado, com o motivo', async () => {
    const { value } = open({ version: null });
    const { user } = renderWithDraft(<BatchSourceProperties />, { draft: value });

    await chooseDependency(user);
    const dialog = await screen.findByRole('dialog', { name: 'Trocar origem' });
    const reason = 'A dependência campanha está sem versão. Escolha a versão no painel Dependências ou troque a origem.';
    const button = within(dialog).getByRole('button', { name: 'Trocar origem' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription(expect.stringContaining(reason));
    await user.click(button);
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(source()).toEqual(exampleBatchSource());
  });

  it('mostra unknown_dependency no campo e leva o foco a ele', async () => {
    const message = 'A dependência campanha não foi declarada.';
    const { value } = open({
      source: ON_RESULT,
      aliases: [],
      problems: [problem('unknown_dependency', message, 'root.batch_source.dependency')],
    });
    renderWithDraft(<BatchSourceProperties />, { draft: value, item: { type: 'inputs' }, field: 'root.batch_source.dependency' });

    const field = screen.getByRole('combobox', { name: 'Dependência' });
    expect(field).toHaveAccessibleDescription(expect.stringContaining(message));
    await waitFor(() => expect(field).toHaveFocus());
    expect(screen.queryByRole('list', { name: 'Problemas da fonte do lote' })).not.toBeInTheDocument();
  });
});

const OTHER_WORKFLOW = '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e50';

let client: QueryClient;
let editor: ReturnType<typeof useDraftEditor>;

/** Keeps the query client and the editor of the render: to wait for what the client does and to redo. */
function KeepClient() {
  client = useQueryClient();
  editor = useDraftEditor();
  return null;
}

/** Holds the columns of the result of `WORKFLOW_A` back until the returned function is called. */
function holdResult() {
  const fetched = globalThis.fetch;
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let answered: Promise<unknown> | null = null;
  vi.stubGlobal('fetch', async (request: Request) => {
    const { pathname } = new URL(request.url);
    if (!pathname.endsWith('/result-interface') || !pathname.includes(WORKFLOW_A)) return fetched(request);
    await held;
    const response = fetched(request);
    answered = response;
    return response;
  });
  // Waits for the answer and for the renders after it: what it would change on screen has changed.
  return async () => {
    release();
    await waitFor(() => expect(answered).not.toBeNull());
    // The query of the columns read the answer, and the notifications it scheduled for the screen ran.
    await act(async () => {
      await answered;
    });
    await waitFor(() => expect(client.isFetching()).toBe(0));
    await act(() => new Promise<void>((resolve) => notifyManager.schedule(resolve)));
  };
}

const LOADING = 'Carregando as colunas do resultado';
const FAILED = 'Não foi possível carregar as colunas do resultado.';
const datasetSide = () => screen.getByRole('radio', { name: 'Dataset' });

describe('voltar para Dataset cancela o resultado escolhido', () => {
  it.each<[string, Schemas['BatchSource']]>([
    ['um dataset', EMPTY],
    ['outro resultado', { ...EMPTY, dataset_id: null, dependency: 'anterior' }],
  ])('com as colunas carregando, sobre %s: quando chegam, a origem não muda', async (_over, before) => {
    const { value } = open({ source: before, aliases: ['campanha', 'anterior'] });
    value.definition.dependencies![1]!.workflow_id = OTHER_WORKFLOW;
    const arrive = holdResult();
    const { user } = renderWithDraft(
      <>
        <KeepClient />
        <BatchSourceProperties />
      </>,
      { draft: value },
    );

    await chooseDependency(user);
    expect(screen.getByText(LOADING)).toBeInTheDocument();
    await user.click(datasetSide());
    expect(datasetSide()).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByText(LOADING)).not.toBeInTheDocument();
    await arrive();

    expect(source()).toEqual(before);
    expect(datasetSide()).toHaveAttribute('aria-checked', 'true');
    // The choice can be made again.
    await chooseDependency(user);
    await waitFor(() => expect(source().dependency).toBe('campanha'), SLOW);
  });

  it('depois do cancelamento, um desfazer que muda a dependência leva o campo ao lado dela na hora', async () => {
    const on = (dependency: string): Schemas['BatchSource'] => ({ ...EMPTY, dataset_id: null, dependency });
    const { value } = open({ source: on('antiga'), aliases: ['campanha', 'anterior', 'antiga'] });
    value.definition.dependencies![1]!.workflow_id = OTHER_WORKFLOW;
    value.definition.dependencies![2]!.workflow_id = OTHER_WORKFLOW;
    holdResult();
    const { user } = renderWithDraft(
      <>
        <KeepClient />
        <BatchSourceProperties />
      </>,
      { draft: value },
    );

    // Another alias of the same workflow changes at once, which is what the undo takes back.
    await chooseDependency(user, 'anterior');
    await chooseDependency(user, 'campanha');
    expect(screen.getByText(LOADING)).toBeInTheDocument();
    await user.click(datasetSide());
    expect(datasetSide()).toHaveAttribute('aria-checked', 'true');

    await user.click(screen.getByRole('button', { name: 'Desfazer' }));

    expect(source()).toEqual(on('antiga'));
    expect(screen.getByRole('radio', { name: 'Resultado de workflow' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('combobox', { name: 'Dependência' })).toHaveTextContent('antiga');

    // Redoing it goes to the side of the dependency too, not back to the dropped choice.
    act(() => editor.redo());
    expect(source()).toEqual(on('anterior'));
    expect(screen.getByRole('radio', { name: 'Resultado de workflow' })).toHaveAttribute('aria-checked', 'true');
  });

  it('com o erro das colunas, o aviso sai e a origem fica no dataset', async () => {
    const { value } = open({ source: EMPTY }, { resultFailures: 1 });
    const { user } = renderWithDraft(<BatchSourceProperties />, { draft: value });

    await chooseDependency(user);
    await screen.findByText(FAILED, undefined, SLOW);
    await user.click(datasetSide());

    expect(screen.queryByText(FAILED)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
    expect(source()).toEqual(EMPTY);
  });

  it('antes de a fonte existir: quando as colunas chegam, nada é criado', async () => {
    const { value } = open();
    value.definition.root.batch_source = null;
    const onResult = vi.fn();
    const arrive = holdResult();
    const { user } = renderWithDraft(
      <>
        <KeepClient />
        <NewBatchSourceOrigin onDataset={vi.fn()} onResult={onResult} onSide={vi.fn()} />
      </>,
      { draft: value },
    );

    await chooseDependency(user);
    expect(screen.getByText(LOADING)).toBeInTheDocument();
    await user.click(datasetSide());
    await arrive();

    expect(currentDefinition().root.batch_source).toBeNull();
    expect(onResult).not.toHaveBeenCalled();
    expect(datasetSide()).toHaveAttribute('aria-checked', 'true');
  });
});

describe('barra Fonte do lote sobre um resultado', () => {
  it('mostra o nome do workflow e a versão', async () => {
    const { value } = open({ source: ON_RESULT });
    renderWithDraft(<BatchSourceBar source={ON_RESULT} symbols={[]} />, { draft: value });

    expect(screen.getByText('Resultado de Campanha de referência · v1')).toBeInTheDocument();
  });

  it('sem versão, diz; com o apelido não declarado, mostra o apelido', () => {
    const { value } = open({ source: ON_RESULT, version: null });
    renderWithDraft(<BatchSourceBar source={ON_RESULT} symbols={[]} />, { draft: value });
    expect(screen.getByText('Resultado de Campanha de referência · sem versão')).toBeInTheDocument();
    cleanup();

    const other = open({ source: ON_RESULT, aliases: [] });
    renderWithDraft(<BatchSourceBar source={ON_RESULT} symbols={[]} />, { draft: other.value });
    expect(screen.getByText('Resultado de campanha')).toBeInTheDocument();
  });
});
