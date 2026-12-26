import '@testing-library/jest-dom/vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient, type Schemas } from '../../api';
import { FluxoRoot } from '../../design-system';
import { DraftEditorProvider, useDraftEditor, type WorkflowDefinition } from '../draft';
import { withNewSourceSetup } from '../sources';
import { addBlock, newSourceBlock } from './blocks';
import { NewSourceDialog } from './NewSourceDialog';
import { analysisResponse } from '../draft/analysis.test-support';

if (!('ResizeObserver' in globalThis)) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
const prototype = Element.prototype as Element & {
  hasPointerCapture?: (id: number) => boolean;
  setPointerCapture?: (id: number) => void;
  releasePointerCapture?: (id: number) => void;
  scrollIntoView?: () => void;
};
prototype.hasPointerCapture ??= () => false;
prototype.setPointerCapture ??= () => {};
prototype.releasePointerCapture ??= () => {};
prototype.scrollIntoView ??= () => {};

const PRECOS = '7b1e4c2a-0d3f-4a5b-8c6d-1e2f3a4b5c11';
const FLAGS = '7b1e4c2a-0d3f-4a5b-8c6d-1e2f3a4b5c12';
const CODIGO = '9d2f5e3b-1a4c-4b6d-9e7f-2a3b4c5d6e01';
const VIGENCIA = '9d2f5e3b-1a4c-4b6d-9e7f-2a3b4c5d6e02';
const PRECO = '9d2f5e3b-1a4c-4b6d-9e7f-2a3b4c5d6e03';
const LOJA = '9d2f5e3b-1a4c-4b6d-9e7f-2a3b4c5d6e04';

function variable(id: string, dataset: string, name: string, type: Schemas['DataType'], scale: number | null = null): Schemas['Variable'] {
  return { id, dataset_id: dataset, column: name.toUpperCase(), name, type, scale };
}

const VARIABLES: Record<string, Schemas['Variable'][]> = {
  [PRECOS]: [
    variable(CODIGO, PRECOS, 'codigo', 'text'),
    variable(VIGENCIA, PRECOS, 'vigencia_inicio', 'date'),
    variable(PRECO, PRECOS, 'preco', 'decimal', 2),
    variable(LOJA, PRECOS, 'loja_id', 'integer'),
  ],
  // Only a boolean: no variable of the record has its type.
  [FLAGS]: [variable('9d2f5e3b-1a4c-4b6d-9e7f-2a3b4c5d6e05', FLAGS, 'ativo', 'boolean')],
};

function dataset(id: string, name: string): Schemas['Dataset'] {
  return {
    id,
    name,
    type: 'table',
    connection_id: 'c0a1b2c3-d4e5-4f60-8a7b-9c0d1e2f3a4b',
    schema_name: 'public',
    object_name: name.toLowerCase(),
    sql: null,
    excel_file_id: null,
    sheet: null,
    columns: [],
    columns_refreshed_at: '2026-11-18T10:00:00Z',
  };
}

function symbol(name: string, type: Schemas['DataType'], origin: Schemas['SymbolOrigin'], groupId: string | null = null): Schemas['Symbol'] {
  return { name, type, scale: type === 'decimal' ? 2 : null, cardinality: 'linear', list: null, origin, node_id: null, group_id: groupId, scope: null };
}

function draft(): Schemas['Draft'] {
  return {
    workflow_id: '3c9d1e2f-7a8b-4c5d-9e0f-1a2b3c4d5e6f',
    revision: 1,
    definition: {
      schema_version: 5,
      kind: 'batch',
      settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
      parameters: [],
      root: {
        batch_source: {
          dataset_id: 'a0a1b2c3-d4e5-4f60-8a7b-9c0d1e2f3a00',
          key: ['nf_id'],
          filters: [],
          order_by: [{ variable: 'nf_id', direction: 'asc' }],
          outputs: [
            { variable_id: 'a0a1b2c3-d4e5-4f60-8a7b-9c0d1e2f3a41', name: 'cod_prod' },
            { variable_id: 'a0a1b2c3-d4e5-4f60-8a7b-9c0d1e2f3a42', name: 'loja_id' },
          ],
        },
        inputs: [],
        nodes: [],
        output: { fields: [] },
      },
    },
    problems: [],
    symbols: [
      symbol('cod_prod', 'text', 'batch_source'),
      symbol('loja_id', 'integer', 'batch_source'),
      // Calculated, and inside a group: never offered to the link.
      symbol('pontos', 'decimal', 'calculation'),
      symbol('meta', 'text', 'source', 'grp_metas'),
    ],
    dependencies: [],
    order: [],
    components: [],
    workflow_dependencies: [],
    groups: [],
    updated_at: '2026-11-21T10:15:00Z',
    updated_by: { id: '8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Bruno Lima' },
  };
}

const WORKFLOW_A = '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const NOTA = '10000000-0000-5000-8000-000000000001';
const PONTOS = '10000000-0000-5000-8000-000000000003';
const INTERFACE: Schemas['ResultInterface'] = {
  workflow_id: WORKFLOW_A,
  workflow_name: 'Campanha de referência',
  version: 1,
  parameters: [],
  columns: [
    { variable_id: PONTOS, name: 'pontos', origin: 'output', type: 'decimal', scale: 2 },
    { variable_id: NOTA, name: 'loja_id', origin: 'key', type: 'integer', scale: null },
  ],
};

function withDependency(): Schemas['Draft'] {
  const source = draft();
  source.definition = { ...source.definition, schema_version: 8, dependencies: [{ alias: 'campanha', workflow_id: WORKFLOW_A, version: 1, parameters: [] }] };
  return source;
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

function simulateApi() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      if (url.pathname.endsWith('/result-interface')) return json(INTERFACE);
      if (request.method === 'GET' && url.pathname === '/v1/datasets') return json({ items: [dataset(PRECOS, 'Preços'), dataset(FLAGS, 'Marcadores')] });
      const match = /^\/v1\/datasets\/([^/]+)\/variables$/.exec(url.pathname);
      if (request.method === 'GET' && match) return json({ items: VARIABLES[match[1]!] ?? [] });
      if (url.pathname.endsWith('/draft/analysis')) return json(analysisResponse());
      if (request.method === 'PUT' && url.pathname.endsWith('/draft')) {
        const body = JSON.parse(await request.clone().text());
        return json({ ...draft(), revision: body.revision + 1, definition: body.definition });
      }
      return new Response('rota não simulada', { status: 599 });
    }),
  );
}

/** The dialog as the canvas uses it: the block it makes goes to the definition, which the probe shows. */
function Harness({ onClose }: { onClose: () => void }) {
  const { definition, change } = useDraftEditor();
  return (
    <>
      <output aria-label="Definição">{JSON.stringify(definition)}</output>
      <NewSourceDialog
        onClose={onClose}
        onCreate={(chosen, variables, setup) =>
          change((current) => {
            const linear = newSourceBlock(current, chosen, variables, { x: 0, y: 0 });
            const block = linear?.type === 'source' ? withNewSourceSetup(linear, setup, variables, current) : null;
            return block ? addBlock(current, block) : current;
          })
        }
      />
    </>
  );
}

function renderDialog(source: Schemas['Draft'] = draft()): { user: UserEvent; onClose: ReturnType<typeof vi.fn> } {
  const user = userEvent.setup({ delay: null });
  const onClose = vi.fn();
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  render(
    <FluxoRoot theme="light">
      <ApiProvider apiUrl="https://api.teste">
        <QueryClientProvider client={queryClient}>
          <DraftEditorProvider draft={source} readOnly={false}>
            <Harness onClose={onClose} />
          </DraftEditorProvider>
        </QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
  return { user, onClose };
}

function currentDefinition(): WorkflowDefinition {
  const probe = document.querySelector('output[aria-label="Definição"]');
  return JSON.parse(probe?.textContent ?? '{}') as WorkflowDefinition;
}

async function choose(user: UserEvent, dialog: HTMLElement, name: string, option: string) {
  await user.click(within(dialog).getByRole('combobox', { name }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('diálogo Incluir bloco Fonte', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('cria um Múltiplo: modo, dataset, ligação só com pares do mesmo tipo e ordenação; Incluir Fonte espera tudo', async () => {
    simulateApi();
    const { user } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Incluir bloco Fonte' });
    expect(dialog).toHaveAccessibleDescription(/^Escolha o dataset ou o resultado de um workflow\./);

    expect(within(within(dialog).getByRole('radiogroup', { name: 'Modo' })).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Linear', 'Múltiplo', 'Filtro']);
    expect(within(dialog).getByRole('radio', { name: 'Linear' })).toHaveAttribute('aria-checked', 'true');
    await user.click(within(dialog).getByRole('radio', { name: 'Múltiplo' }));
    await user.click(await within(dialog).findByRole('button', { name: /Preços/ }));
    expect(await within(dialog).findByText('Preços · 4 variáveis')).toBeInTheDocument();

    const create = within(dialog).getByRole('button', { name: 'Incluir Fonte' });
    expect(create).toHaveAttribute('aria-disabled', 'true');
    expect(create).toHaveAccessibleDescription(/Escolha a ligação/);

    // Only read, linear variables visible in the root, with a dataset variable of the same type.
    await user.click(within(dialog).getByRole('combobox', { name: 'Variável do workflow' }));
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual(['cod_prod · Texto', 'loja_id · Inteiro']);
    await user.click(screen.getByRole('option', { name: 'loja_id · Inteiro' }));
    // The namesake of the same type comes chosen; only the dataset variables of the type are offered.
    expect(within(dialog).getByRole('combobox', { name: 'Variável do dataset' })).toHaveTextContent('loja_id · Inteiro');
    await user.click(within(dialog).getByRole('combobox', { name: 'Variável do dataset' }));
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual(['loja_id · Inteiro']);
    await user.keyboard('{Escape}');

    const waiting = within(dialog).getByRole('button', { name: 'Incluir Fonte' });
    expect(waiting).toHaveAttribute('aria-disabled', 'true');
    expect(waiting).toHaveAccessibleDescription(/Escolha a ordenação dos itens da lista\./);
    expect(within(dialog).getByRole('group', { name: 'Ordenação' })).toHaveAccessibleDescription('Define a ordem dos itens da lista.');
    await choose(user, dialog, 'Variável', 'vigencia_inicio · Data');
    await choose(user, dialog, 'Direção', 'Decrescente');

    const ready = within(dialog).getByRole('button', { name: 'Incluir Fonte' });
    expect(ready).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(ready);
    expect(currentDefinition().root.nodes).toEqual([
      {
        id: 'src_1',
        type: 'source',
        name: 'Fonte 1',
        description: null,
        position: { x: 0, y: 0 },
        mode: 'multiple',
        dataset_id: PRECOS,
        list_name: 'src_1',
        links: [{ variable: 'loja_id', column_variable_id: LOJA }],
        filters: [],
        order_by: [{ variable_id: VIGENCIA, direction: 'desc' }],
        no_items: 'empty_list',
        row_limit: 10_000,
        current_record: 'exclude',
        // The dataset variables, with a free name where the workflow already has one (`loja_id`).
        outputs: [
          { variable_id: CODIGO, name: 'codigo' },
          { variable_id: VIGENCIA, name: 'vigencia_inicio' },
          { variable_id: PRECO, name: 'preco' },
          { variable_id: LOJA, name: 'loja_id_2' },
        ],
      },
    ]);
  });

  it('cria um Filtro com a primeira ligação, sem ordenação', async () => {
    simulateApi();
    const { user } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Incluir bloco Fonte' });

    await user.click(within(dialog).getByRole('radio', { name: 'Filtro' }));
    await user.click(await within(dialog).findByRole('button', { name: /Preços/ }));
    await within(dialog).findByText('Preços · 4 variáveis');
    expect(within(dialog).queryByRole('group', { name: 'Ordenação' })).not.toBeInTheDocument();
    await choose(user, dialog, 'Variável do workflow', 'cod_prod · Texto');
    await choose(user, dialog, 'Variável do dataset', 'codigo · Texto');
    await user.click(within(dialog).getByRole('button', { name: 'Incluir Fonte' }));

    expect(currentDefinition().root.nodes[0]).toEqual({
      id: 'src_1',
      type: 'source',
      name: 'Fonte 1',
      description: null,
      position: { x: 0, y: 0 },
      mode: 'filter',
      dataset_id: PRECOS,
      links: [{ variable: 'cod_prod', column_variable_id: CODIGO }],
      filters: [],
      exists: true,
    });
  });

  it('sem nenhum par do mesmo tipo, avisa e não cria o bloco', async () => {
    simulateApi();
    const { user } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Incluir bloco Fonte' });

    await user.click(within(dialog).getByRole('radio', { name: 'Múltiplo' }));
    await user.click(await within(dialog).findByRole('button', { name: /Marcadores/ }));
    await within(dialog).findByText('Marcadores · 1 variável');
    expect(within(dialog).getAllByText('Nenhuma variável do registro combina com as colunas deste dataset.').length).toBeGreaterThan(0);
    expect(within(dialog).queryByRole('combobox', { name: 'Variável do workflow' })).not.toBeInTheDocument();
    const create = within(dialog).getByRole('button', { name: 'Incluir Fonte' });
    expect(create).toHaveAttribute('aria-disabled', 'true');
    await user.click(create);
    expect(currentDefinition().root.nodes).toEqual([]);

    // The Linear needs no link: it can be included over the same dataset.
    await user.click(within(dialog).getByRole('radio', { name: 'Linear' }));
    expect(within(dialog).queryByText('Nenhuma variável do registro combina com as colunas deste dataset.')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Incluir Fonte' }));
    expect(currentDefinition().root.nodes[0]).toMatchObject({ mode: 'linear', links: [], dataset_id: FLAGS });
  });

  async function chooseResult(user: UserEvent, mode: string) {
    const dialog = await screen.findByRole('dialog', { name: 'Incluir bloco Fonte' });
    await user.click(within(dialog).getByRole('radio', { name: mode }));
    await user.click(within(dialog).getByRole('radio', { name: 'Resultado de workflow' }));
    await choose(user, dialog, 'Dependência', 'campanha · v1');
    await within(dialog).findByText('campanha · 2 colunas');
    return dialog;
  }

  const newBlockBase = { id: 'src_1', type: 'source', name: 'Fonte 1', description: null, position: { x: 0, y: 0 }, dataset_id: null, dependency: 'campanha' };

  it('cria uma Linear sobre um resultado, com a chave na ordem e as colunas de chave antes na saída', async () => {
    simulateApi();
    const { user } = renderDialog(withDependency());
    const dialog = await chooseResult(user, 'Linear');
    await user.click(within(dialog).getByRole('button', { name: 'Incluir Fonte' }));

    expect(currentDefinition().root.nodes[0]).toEqual({
      ...newBlockBase,
      mode: 'linear',
      links: [],
      filters: [],
      exists: null,
      no_match: 'error',
      multiple_rows: 'error',
      order_by: [{ variable_id: NOTA, direction: 'asc' }],
      // `loja_id` is already a variable of the workflow.
      outputs: [
        { variable_id: NOTA, name: 'loja_id_2' },
        { variable_id: PONTOS, name: 'pontos' },
      ],
    });
  });

  it('cria um Múltiplo sobre um resultado, com a ligação e a ordenação nas colunas dele', async () => {
    simulateApi();
    const { user } = renderDialog(withDependency());
    const dialog = await chooseResult(user, 'Múltiplo');
    await choose(user, dialog, 'Variável do workflow', 'loja_id · Inteiro');
    await choose(user, dialog, 'Variável', 'pontos · Decimal');
    await user.click(within(dialog).getByRole('button', { name: 'Incluir Fonte' }));

    expect(currentDefinition().root.nodes[0]).toMatchObject({
      ...newBlockBase,
      mode: 'multiple',
      links: [{ variable: 'loja_id', column_variable_id: NOTA }],
      order_by: [{ variable_id: PONTOS, direction: 'asc' }],
    });
  });

  it('cria um Filtro sobre um resultado', async () => {
    simulateApi();
    const { user } = renderDialog(withDependency());
    const dialog = await chooseResult(user, 'Filtro');
    await choose(user, dialog, 'Variável do workflow', 'loja_id · Inteiro');
    await user.click(within(dialog).getByRole('button', { name: 'Incluir Fonte' }));

    expect(currentDefinition().root.nodes[0]).toEqual({
      ...newBlockBase,
      mode: 'filter',
      links: [{ variable: 'loja_id', column_variable_id: NOTA }],
      filters: [],
      exists: true,
    });
  });

  it('sem nenhum par do mesmo tipo no resultado, fala do resultado', async () => {
    simulateApi();
    const source = withDependency();
    source.symbols = [symbol('cod_prod', 'text', 'batch_source')];
    const { user } = renderDialog(source);
    const dialog = await chooseResult(user, 'Filtro');

    expect(within(dialog).getAllByText('Nenhuma variável do registro combina com as colunas deste resultado.').length).toBeGreaterThan(0);
  });

  it('com o apelido sem versão, diz o que fazer, sem Tentar de novo, e deixa trocar a origem', async () => {
    const source = withDependency();
    source.definition.dependencies![0] = { ...source.definition.dependencies![0]!, version: null };
    const { user } = renderDialog(source);
    const dialog = await screen.findByRole('dialog', { name: 'Incluir bloco Fonte' });

    await user.click(within(dialog).getByRole('radio', { name: 'Resultado de workflow' }));
    await choose(user, dialog, 'Dependência', 'campanha · sem versão');

    expect(
      within(dialog).getByText('A dependência campanha está sem versão. Escolha a versão no painel Dependências ou troque a origem.'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Incluir Fonte' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Trocar origem' }));
    expect(within(dialog).getByRole('radiogroup', { name: 'Origem' })).toBeInTheDocument();
  });
});
