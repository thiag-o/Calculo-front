// The blocked records in the panel of an execution (E13-18 to E13-20, E13-48), with the examples of the contract: B read the
// result of A, whose items 3 of the note 5 and 1 of the note 14 failed, so the notes 5 and 14 of B are blocked.
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { OPERATOR_PERMISSIONS, completed, json, renderScreen, savedDraft, simulateApi, type SimulatedApi } from '../api/executions.test-support';
import { ExecutionPanel, type ExecutionPanelProps } from '.';

type Execution = Schemas['Execution'];
type RecordSummary = Schemas['ExecutionRecordSummary'];

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d01';
const ORIGIN = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d02';
const ORIGIN_NAME = 'Campanha de referência — origem';
const KEY_5 = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f01';
const KEY_14 = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f02';
const ITEM_5 = 'b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f9011';
const ITEM_14 = 'b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f9012';
const GET = `GET /v1/executions/${ID}`;
const RECORDS = `GET /v1/executions/${ID}/records`;
const DISMISS = `POST /v1/executions/${ID}/dismissals`;
const PERMISSIONS = [...OPERATOR_PERMISSIONS, 'errors.ignore', 'executions.reprocess'];
const JUSTIFICATION = 'Item de teste, sem pontuação nesta campanha.';
const NOTE = 'Os bloqueados só passam se o erro já foi resolvido na origem.';

const TOTALS = { read: 20, ok: 18, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 0, blocked: 2 };
const GROUP = { node_id: 'itens', node_name: 'Itens da nota', code: 'dependency_blocked' as const, count: 2, paths: [] };

let api: SimulatedApi;

function blockedBy(note: string, item: string, resultKey: string, records = 1): Schemas['BlockedBy'] {
  return {
    node_id: 'itens',
    alias: 'campanha',
    workflow_name: ORIGIN_NAME,
    execution_id: ORIGIN,
    record_key: { nota_id: note, item_seq: item },
    result_key: resultKey,
    blocked_records: records,
  };
}

function blockedSummary(note: string, resultKey: string, by: Schemas['BlockedBy']): RecordSummary {
  return {
    result_key: resultKey,
    record_key: { nota_id: note },
    status: 'blocked',
    error_node_id: 'itens',
    error_code: 'dependency_blocked',
    error_path: null,
    blocked_by: by,
  };
}

const NOTE_5 = blockedSummary('5', KEY_5, blockedBy('5', '3', ITEM_5));
const NOTE_14 = blockedSummary('14', KEY_14, blockedBy('14', '1', ITEM_14));

function record5(by = blockedBy('5', '3', ITEM_5)): Schemas['ExecutionRecord'] {
  return {
    execution_id: ID,
    trace_level: 'minimal',
    record_key: { nota_id: '5' },
    status: 'blocked',
    blocked_by: by,
    input_hash: 'sha256:a1b2c3',
    output_hash: null,
    outputs: null,
    trace: null,
  };
}

/** B finished with the 18 and the 2 of the contract. */
function closing(partial: Partial<Execution> = {}): Execution {
  return completed({
    id: ID,
    status: 'completed_with_errors',
    workflow_version: 1,
    total_records: 20,
    progress: { chunks_done: 1, records_done: 20 },
    totals: TOTALS,
    error_groups: [GROUP],
    dependencies: [
      {
        alias: 'campanha',
        workflow: { id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31', name: ORIGIN_NAME },
        version: 1,
        execution: { id: ORIGIN, mode: 'batch', status: 'completed_with_errors' },
        how: 'triggered',
        unmatched_failed_records: 0,
      },
    ],
    ...partial,
  });
}

beforeEach(() => {
  api = simulateApi(PERMISSIONS);
  api.respond(GET, json(closing()));
  api.respond(RECORDS, json({ items: [NOTE_5, NOTE_14], next_cursor: null }));
  api.respond(`GET /v1/executions/${ID}/dismissals`, json({ items: [], next_cursor: null }));
  api.respond(`GET /v1/executions/${ID}/records/${KEY_5}`, json(record5()));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderPanel(props: Partial<ExecutionPanelProps> = {}) {
  return renderScreen(<ExecutionPanel executionId={ID} {...props} />);
}

const totals = () => screen.findByRole('region', { name: 'Totais' });
const groups = () => screen.findByRole('region', { name: 'Erros agrupados' });

async function openNote5(user: ReturnType<typeof renderScreen>['user']) {
  await user.click(await screen.findByRole('button', { name: 'Abrir o trace de nota_id 5' }));
  const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
  await within(drawer).findByText(/Falhou em/);
  return drawer;
}

describe('Painel da execução: registros bloqueados', () => {
  it('mostra o total "Bloqueados" ao lado dos 18 certos', async () => {
    renderPanel();
    const box = await totals();
    expect(within(box).getByText('Bloqueados').closest('div')).toHaveTextContent('Bloqueados2');
    expect(within(box).getByText('Ok').closest('div')).toHaveTextContent('Ok18');
  });

  it('o filtro "bloqueado" pede ?status=blocked e a linha diz "bloqueado"', async () => {
    const { user } = renderPanel();
    expect(await screen.findAllByText('bloqueado')).toHaveLength(2);

    await user.click(screen.getByRole('combobox', { name: 'Status' }));
    await user.click(await screen.findByRole('option', { name: 'bloqueado' }));

    await waitFor(() => expect(api.callsTo(RECORDS).some((request) => new URL(request.url).searchParams.get('status') === 'blocked')).toBe(true));
  });

  it('sem bloqueado, a tela não tem o total, o filtro nem a nota', async () => {
    api.respond(GET, json(closing({ totals: { ...TOTALS, ok: 18, error: 2, blocked: 0 }, error_groups: [], dependencies: [] })));
    api.respond(RECORDS, json({ items: [], next_cursor: null }));
    const { user } = renderPanel();

    expect(within(await totals()).queryByText('Bloqueados')).not.toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Status' }));
    expect(await screen.findByRole('option', { name: 'erro' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'bloqueado' })).not.toBeInTheDocument();
  });

  it('o grupo dependency_blocked mostra o nome do bloco, sem "Depurar o primeiro"', async () => {
    renderPanel({ onDebugRecord: vi.fn() });
    const line = within(await groups()).getByRole('listitem');
    for (const part of ['Itens da nota', 'dependency_blocked', '2 registros']) expect(line).toHaveTextContent(part);
    expect(within(line).queryByRole('button', { name: /Depurar/ })).not.toBeInTheDocument();
  });

  it('a gaveta da nota 5 leva ao registro do item 3 na execução da origem, sem "Depurar"', async () => {
    const onOpenExecution = vi.fn();
    const { user } = renderPanel({ onOpenExecution, onDebugRecord: vi.fn() });
    const drawer = await openNote5(user);

    expect(drawer).toHaveTextContent(`Falhou em ${ORIGIN_NAME}: nota_id 5 · item_seq 3`);
    expect(drawer).not.toHaveTextContent('e mais');
    expect(drawer).toHaveTextContent('O registro parou antes do cálculo.');
    expect(within(drawer).queryByRole('button', { name: 'Depurar' })).not.toBeInTheDocument();
    await user.click(within(drawer).getByRole('button', { name: `Abrir o registro nota_id 5 · item_seq 3 de ${ORIGIN_NAME}` }));

    expect(onOpenExecution).toHaveBeenCalledWith(ORIGIN, { resultKey: ITEM_5 });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Trace do registro' })).not.toBeInTheDocument());
  });

  it('a linha de um registro bloqueado não tem "Depurar"', async () => {
    renderPanel({ onDebugRecord: vi.fn() });
    await screen.findByRole('button', { name: 'Abrir o trace de nota_id 5' });
    expect(screen.queryByRole('button', { name: 'Depurar nota_id 5' })).not.toBeInTheDocument();
  });

  it('com mais registros da origem, diz quantos são além do mostrado; sem a navegação, o registro é texto', async () => {
    api.respond(`GET /v1/executions/${ID}/records/${KEY_5}`, json(record5(blockedBy('5', '3', ITEM_5, 3))));
    const { user } = renderPanel();
    const drawer = await openNote5(user);

    expect(drawer).toHaveTextContent('nota_id 5 · item_seq 3 e mais 2');
    expect(within(drawer).queryByRole('button', { name: /Abrir o registro/ })).not.toBeInTheDocument();
    expect(drawer).not.toHaveTextContent('O registro parou antes do cálculo.');
  });

  it('no trace mínimo, é a gaveta de um registro sem valores mais a linha "Falhou em", sem texto de erro', async () => {
    const { user } = renderPanel();
    const drawer = await openNote5(user);

    expect(drawer).toHaveTextContent('Esta execução guardou o trace mínimo.');
    expect(within(drawer).getByLabelText('Hashes')).toBeInTheDocument();
    expect(drawer).toHaveTextContent(`Falhou em ${ORIGIN_NAME}: nota_id 5 · item_seq 3`);
    expect(drawer).not.toHaveTextContent('usado aqui falhou');
  });

  const MESSAGE = 'Um registro de Campanha de referência — origem usado aqui falhou.';

  it.each([
    ['standard', 'sem blocos no trace', []],
    [
      'full',
      'com o bloco do erro sem erro próprio',
      [{ type: 'source', mode: 'linear', node_id: 'itens', status: 'not_run', values: {}, rows_found: null, row_keys: [], warnings: [], error: null }],
    ],
  ] as const)('com o trace %s (%s), a mensagem da API aparece uma vez', async (level, _case, nodes) => {
    const trace = {
      status: 'blocked',
      record_key: { nota_id: '5' },
      inputs: [],
      nodes,
      outputs: {},
      input_hash: 'sha256:a1b2c3',
      output_hash: null,
      error: { node_id: 'itens', path: null, code: 'dependency_blocked', message: MESSAGE, values: {} },
      warnings: [],
    };
    api.respond(`GET /v1/executions/${ID}/records/${KEY_5}`, json({ ...record5(), trace_level: level, outputs: {}, trace }));
    api.respond(
      `GET /v1/executions/${ID}/definition`,
      json({ draft_revision: 5, workflow_version: 1, variable_types: {}, definition: savedDraft(5).definition, components: {} }),
    );
    // As the editor's trace (F246): the error of a blocked record shows even with its block in the list, without one of its own.
    const { user } = renderPanel({
      renderRecordTrace: ({ trace: shown }) => <p>{shown.error?.message}</p>,
    });
    const drawer = await openNote5(user);

    await waitFor(() => expect(within(drawer).getAllByText(MESSAGE)).toHaveLength(1));
    expect(drawer).toHaveTextContent(`Falhou em ${ORIGIN_NAME}: nota_id 5 · item_seq 3`);
  });

  it('sem o componente do trace, a própria gaveta mostra a mensagem da API, uma vez', async () => {
    const trace = {
      status: 'blocked',
      record_key: { nota_id: '5' },
      inputs: [],
      nodes: [],
      outputs: {},
      input_hash: 'sha256:a1b2c3',
      output_hash: null,
      error: { node_id: 'itens', path: null, code: 'dependency_blocked', message: MESSAGE, values: {} },
      warnings: [],
    };
    api.respond(`GET /v1/executions/${ID}/records/${KEY_5}`, json({ ...record5(), trace_level: 'standard', outputs: {}, trace }));
    const { user } = renderPanel();
    const drawer = await openNote5(user);

    expect(within(drawer).getAllByText(MESSAGE)).toHaveLength(1);
  });

  it('abre a gaveta do registro pedido pelo endereço', async () => {
    renderPanel({ openRecordKey: KEY_5 });
    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
    expect(await within(drawer).findByText(/Falhou em/)).toBeInTheDocument();
  });
});

describe('Painel da execução: ignorar e reprocessar os bloqueados', () => {
  it('ignora 1 erro e 1 bloqueado juntos, com a contagem dos dois', async () => {
    const failed: RecordSummary = {
      ...NOTE_5,
      status: 'error',
      error_code: 'multiple_rows',
      blocked_by: null,
    };
    api.respond(GET, json(closing({ totals: { ...TOTALS, ok: 17, error: 1, blocked: 1 }, error_groups: [] })));
    api.respond(RECORDS, json({ items: [failed, NOTE_14], next_cursor: null }));
    api.respond(DISMISS, json({ dismissed: 2, totals: { ...TOTALS, blocked: 0, error: 0, dismissed: 2 } }));
    const { user } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Selecionar registros' }));
    await user.click(screen.getByRole('checkbox', { name: 'Todos os carregados' }));
    const bar = screen.getByRole('group', { name: 'Seleção de registros' });
    expect(within(bar).getByRole('status')).toHaveTextContent('2 selecionados, 1 com erro e 1 bloqueado');
    await user.click(within(bar).getByRole('button', { name: 'Ignorar com justificativa' }));

    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 2 registros?' });
    expect(dialog).toHaveTextContent('2 registros: 1 com erro e 1 bloqueado.');
    await user.click(within(dialog).getByRole('textbox', { name: 'Justificativa' }));
    await user.paste(JUSTIFICATION);
    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));

    await waitFor(() => expect(api.callsTo(DISMISS)).toHaveLength(1));
    expect(await api.callsTo(DISMISS)[0]!.json()).toEqual({ result_keys: [KEY_5, KEY_14], justification: JUSTIFICATION });
  });

  it('ignora o grupo dos bloqueados', async () => {
    api.respond(DISMISS, json({ dismissed: 2, totals: { ...TOTALS, blocked: 0, dismissed: 2 } }));
    const { user } = renderPanel();

    await user.click(within(await groups()).getByRole('button', { name: /^Ignorar com justificativa os 2 registros/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 2 registros bloqueados?' });
    await user.click(within(dialog).getByRole('textbox', { name: 'Justificativa' }));
    await user.paste(JUSTIFICATION);
    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));

    await waitFor(() => expect(api.callsTo(DISMISS)).toHaveLength(1));
    expect(await api.callsTo(DISMISS)[0]!.json()).toEqual({ error_group: { node_id: 'itens', code: 'dependency_blocked' }, justification: JUSTIFICATION });
  });

  it('"Reprocessar falhas" aparece só com bloqueados, com a nota e o link da origem', async () => {
    const onOpenExecution = vi.fn();
    const { user } = renderPanel({ onOpenExecution });

    await user.click(await screen.findByRole('button', { name: 'Reprocessar falhas' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    expect(dialog).toHaveAccessibleDescription('Relê só os 2 registros bloqueados, na mesma versão e no mesmo período.');
    expect(dialog).toHaveTextContent(NOTE);
    await user.click(within(dialog).getByRole('button', { name: `Abrir a execução de ${ORIGIN_NAME}` }));

    expect(onOpenExecution).toHaveBeenCalledWith(ORIGIN);
  });

  it('com erro e bloqueado, o diálogo conta os dois', async () => {
    api.respond(GET, json(closing({ totals: { ...TOTALS, ok: 18, error: 1, blocked: 1 } })));
    const { user } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Reprocessar falhas' }));
    expect(await screen.findByRole('dialog', { name: 'Reprocessar falhas' })).toHaveAccessibleDescription(
      'Relê só 2 registros: 1 com erro e 1 bloqueado, na mesma versão e no mesmo período.',
    );
  });
});
