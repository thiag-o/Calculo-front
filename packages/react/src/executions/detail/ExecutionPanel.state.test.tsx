// The panel of an execution with what epic 9 brings (E9-26): the waits and the application of the Estado, the Estado section,
// "Cancelar execução" after the final transaction and the Estado block in the trace drawer.
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { OPERATOR_PERMISSIONS, completed, execution, json, problem, renderScreen, simulateApi, type SimulatedApi } from '../api/executions.test-support';
import { ExecutionPanel } from '.';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const HOLDER_ID = '3f2a1c5e-9b8d-4c7f-8a6e-1d2c3b4a5f60';
const STATE_ID = '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a04';
const GET = `GET /v1/executions/${ID}`;
const CANCEL = `POST /v1/executions/${ID}/cancel`;
const RECORDS = `GET /v1/executions/${ID}/records`;
const RESULT_KEY = 'a'.repeat(64);
const RECORD = `GET /v1/executions/${ID}/records/${RESULT_KEY}`;
const DEFINITION = `GET /v1/executions/${ID}/definition`;

type Execution = Schemas['Execution'];
type Application = NonNullable<Execution['state_application']>;
type Item = Application['states'][number];

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderPanel(props: Partial<Parameters<typeof ExecutionPanel>[0]> = {}) {
  return renderScreen(<ExecutionPanel executionId={ID} {...props} />);
}

function dotOf(word: HTMLElement): string | undefined {
  const status = word.closest('.fc-status')!;
  return Array.from(status.classList).find((cssClass) => cssClass.startsWith('fc-status-') && cssClass !== 'fc-status-pulsing');
}

function pulses(word: HTMLElement): boolean {
  return word.closest('.fc-status')!.classList.contains('fc-status-pulsing');
}

/** The budget of the contract example: 1.000,00 → 0,00, 48 records, version 49. */
function budget(partial: Partial<Item> = {}): Item {
  return {
    state_id: STATE_ID,
    state_name: 'Orçamento da campanha',
    node_id: 'orcamento',
    keyed: false,
    before: '1000.00',
    after: '0.00',
    initial: true,
    version_before: null,
    version_after: 49,
    keys_touched: null,
    records_applied: 48,
    ...partial,
  };
}

function ceiling(): Item {
  return budget({
    state_id: '9f0a1b2c-3d4e-4f5a-8b6c-7d8e9f0a1b05',
    state_name: 'Teto por cliente',
    node_id: 'teto',
    keyed: true,
    before: null,
    after: null,
    initial: null,
    version_before: null,
    version_after: null,
    keys_touched: 8,
  });
}

function application(partial: Partial<Application> = {}): Application {
  return {
    applied: true,
    lock: { status: 'released', waiting_since: '2026-11-28T09:00:03Z', acquired_at: '2026-11-28T09:00:04Z', released_at: '2026-11-28T09:01:00Z', waiting_for: null },
    progress: { chunks_done: 3, records_done: 58 },
    states: [budget()],
    ...partial,
  };
}

function withState(partial: Partial<Execution> = {}, state: Partial<Application> = {}): Execution {
  return completed({ id: ID, state_application: application(state), ...partial });
}

describe('Painel da execução (épico 9): a espera e a aplicação do estado', () => {
  it('aguardando estado: âmbar sem pulsar, a nota com o link para quem segura a trava e a fase da aplicação', async () => {
    api.respond(
      GET,
      json(
        execution({
          id: ID,
          status: 'awaiting_state',
          total_records: 58,
          progress: { chunks_done: 3, records_done: 58 },
          state_application: application({
            applied: false,
            lock: {
              status: 'waiting',
              waiting_since: '2026-11-28T09:00:03Z',
              acquired_at: null,
              released_at: null,
              waiting_for: { id: HOLDER_ID, workflow_name: 'Campanha de referência — orçamento', status: 'applying_state' },
            },
            progress: { chunks_done: 0, records_done: 0 },
            states: [budget({ before: null, after: null, initial: null, version_after: null, records_applied: 0 })],
          }),
        }),
      ),
    );
    const onOpenExecution = vi.fn();
    const { user } = renderPanel({ onOpenExecution });

    const word = await screen.findAllByText('Aguardando estado');
    const status = word.find((element) => element.closest('.fc-status'))!;
    expect(dotOf(status)).toBe('fc-status-amber');
    expect(pulses(status)).toBe(false);

    expect(await screen.findByText('Aguardando o estado')).toBeInTheDocument();
    expect(document.body).toHaveTextContent('Aguardando a execução 3f2a1c terminar de aplicar o estado Orçamento da campanha.');
    await user.click(screen.getByRole('button', { name: '3f2a1c' }));
    expect(onOpenExecution).toHaveBeenCalledWith(HOLDER_ID);

    const phases = screen.getByRole('region', { name: 'Fases' });
    const apply = within(phases).getByText('Aplicação do estado').closest('li')!;
    expect(apply).toHaveAttribute('aria-current', 'step');
    expect(apply).toHaveTextContent('aguardando o estado');
  });

  it('sem o callback, a execução que segura a trava é só texto', async () => {
    api.respond(
      GET,
      json(
        execution({
          id: ID,
          status: 'awaiting_state',
          total_records: 58,
          state_application: application({
            applied: false,
            lock: { status: 'waiting', waiting_since: '2026-11-28T09:00:03Z', acquired_at: null, released_at: null, waiting_for: { id: HOLDER_ID, workflow_name: 'Outro', status: 'applying_state' } },
            states: [budget({ before: null, after: null, version_after: null })],
          }),
        }),
      ),
    );
    renderPanel();

    expect(await screen.findByText('3f2a1c')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '3f2a1c' })).not.toBeInTheDocument();
  });

  it('aplicando o estado: "Calculando" pulsando, a fase em andamento e o andamento da aplicação', async () => {
    api.respond(
      GET,
      json(
        execution({
          id: ID,
          status: 'applying_state',
          total_records: 120,
          progress: { chunks_done: 6, records_done: 120 },
          state_application: application({
            applied: false,
            lock: { status: 'held', waiting_since: '2026-11-28T09:00:03Z', acquired_at: '2026-11-28T09:00:04Z', released_at: null, waiting_for: null },
            progress: { chunks_done: 2, records_done: 40 },
          }),
        }),
      ),
    );
    renderPanel();

    const word = (await screen.findAllByText('Calculando')).find((element) => element.closest('.fc-status'))!;
    expect(dotOf(word)).toBe('fc-status-amber');
    expect(pulses(word)).toBe(true);
    const phases = screen.getByRole('region', { name: 'Fases' });
    expect(within(phases).getByText('Aplicação do estado').closest('li')).toHaveTextContent('em andamento');
    expect(within(phases).getByText('Cálculo').closest('li')).toHaveTextContent('concluída');
    const bar = within(phases).getByRole('progressbar', { name: 'Registros aplicados' });
    expect(bar).toHaveAttribute('aria-valuenow', '40');
    expect(bar).toHaveAttribute('aria-valuetext', 'Aplicando o estado: 40 de 120 registros · 33% · 2 chunks concluídos');
  });

  it('um workflow sem estado não tem a fase da aplicação nem a seção Estado', async () => {
    api.respond(GET, json(completed({ id: ID })));
    renderPanel();

    const phases = await screen.findByRole('region', { name: 'Fases' });
    expect(within(phases).queryByText('Aplicação do estado')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Estado' })).not.toBeInTheDocument();
  });

  it('abortada depois de pedir a trava: a fase da aplicação fica interrompida', async () => {
    api.respond(
      GET,
      json(
        withState(
          { status: 'aborted', abort_reason: { code: 'error_limit_exceeded', message: 'Passou do limite de erro.' } },
          { applied: false, lock: { status: 'released', waiting_since: '2026-11-28T09:00:03Z', acquired_at: '2026-11-28T09:00:04Z', released_at: '2026-11-28T09:00:30Z', waiting_for: null } },
        ),
      ),
    );
    renderPanel();

    const phases = await screen.findByRole('region', { name: 'Fases' });
    expect(within(phases).getByText('Aplicação do estado').closest('li')).toHaveTextContent('interrompida');
  });

  it('o abort state_initial_value diz o que fazer e que o estado não mudou', async () => {
    api.respond(
      GET,
      json(withState({ status: 'aborted', abort_reason: { code: 'state_initial_value', message: 'O valor inicial do estado não pôde ser lido.' } }, { applied: false })),
    );
    renderPanel();

    const notice = (await screen.findByText('Execução abortada')).closest('div')!.parentElement!;
    expect(notice).toHaveTextContent('state_initial_value');
    expect(notice).toHaveTextContent('Confira o valor inicial do estado');
  });
});

describe('Painel da execução (épico 9): a seção Estado', () => {
  it('a primeira execução do orçamento: antes, depois, registros e versão', async () => {
    api.respond(GET, json(withState()));
    renderPanel();

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(within(section).getByText('Orçamento da campanha · 1.000,00 → 0,00 · 48 registros · versão 49')).toBeInTheDocument();
    expect(within(section).queryByText('provisório')).not.toBeInTheDocument();
    expect(within(section).queryByText(/o estado não mudou/i)).not.toBeInTheDocument();
  });

  it('o estado por chave: a contagem das chaves e dos registros', async () => {
    api.respond(GET, json(withState({}, { states: [ceiling()] })));
    renderPanel();

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(within(section).getByText('Teto por cliente · 8 chaves · 48 registros')).toBeInTheDocument();
  });

  it('uma chave e um registro ficam no singular', async () => {
    api.respond(GET, json(withState({}, { states: [{ ...ceiling(), keys_touched: 1, records_applied: 1 }] })));
    renderPanel();

    expect(await screen.findByText('Teto por cliente · 1 chave · 1 registro')).toBeInTheDocument();
  });

  it('antes da transação final os valores são "provisório"', async () => {
    api.respond(
      GET,
      json(
        withState(
          { status: 'applying_state', finished_at: null, total_records: 120, progress: { chunks_done: 6, records_done: 120 } },
          { applied: false, progress: { chunks_done: 1, records_done: 20 }, states: [budget({ before: '1000.00', after: '620.50', version_after: 48, records_applied: 20 })] },
        ),
      ),
    );
    renderPanel();

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(within(section).getByText('Orçamento da campanha · 1.000,00 → 620,50 · 20 registros · versão 48')).toBeInTheDocument();
    expect(within(section).getByText('provisório')).toBeInTheDocument();
  });

  it('numa simulação: "Simulação: o estado não mudou."', async () => {
    api.respond(GET, json(withState({ mode: 'simulation' })));
    renderPanel();

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(within(section).getByText('Simulação: o estado não mudou.')).toBeInTheDocument();
    expect(within(section).queryByText('provisório')).not.toBeInTheDocument();
  });

  it('no cálculo para outro workflow o estado é simulado, sem valor "provisório" (E13-13)', async () => {
    api.respond(GET, json(withState({ mode: 'dependency', parent_execution: { id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d01' } }, { applied: false })));
    api.respond(`${GET}/tree`, json({ root_id: ID, requested_id: ID, nodes: [] }));
    renderPanel();

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(within(section).getByText('Simulação: o estado não mudou.')).toBeInTheDocument();
    expect(within(section).queryByText('provisório')).not.toBeInTheDocument();
  });

  it.each(['aborted', 'cancelled'] as const)('%s: "O estado não mudou." e nenhum valor provisório', async (status) => {
    api.respond(GET, json(withState({ status, ...(status === 'aborted' ? { abort_reason: { code: 'internal_error' as const, message: 'Falha interna.' } } : {}) }, { applied: false })));
    renderPanel();

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(within(section).getByText('O estado não mudou.')).toBeInTheDocument();
    expect(within(section).getByText('Orçamento da campanha')).toBeInTheDocument();
    expect(within(section).queryByText(/1\.000,00/)).not.toBeInTheDocument();
  });

  it('"Abrir estado" só aparece com states.view e abre o estado pelo callback', async () => {
    api = simulateApi([...OPERATOR_PERMISSIONS, 'states.view']);
    api.respond(GET, json(withState()));
    const onOpenState = vi.fn();
    const { user } = renderPanel({ onOpenState });

    await user.click(await screen.findByRole('button', { name: 'Abrir estado' }));
    expect(onOpenState).toHaveBeenCalledWith(STATE_ID);
  });

  it('sem states.view, ou sem o callback, não há "Abrir estado"', async () => {
    api.respond(GET, json(withState()));
    const { queryClient } = renderPanel({ onOpenState: vi.fn() });

    await screen.findByRole('region', { name: 'Estado' });
    expect(screen.queryByRole('button', { name: 'Abrir estado' })).not.toBeInTheDocument();
    queryClient.clear();
  });
});

describe('Painel da execução (épico 9): Cancelar depois da transação final', () => {
  it('com o estado aplicado, o botão fica desabilitado com "O estado já foi aplicado."', async () => {
    api.respond(GET, json(withState({ status: 'delivering', finished_at: null }, { applied: true })));
    renderPanel();

    const button = await screen.findByRole('button', { name: 'Cancelar execução' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('O estado já foi aplicado.');
  });

  it('antes da transação final, o botão segue ativo', async () => {
    api.respond(GET, json(withState({ status: 'applying_state', finished_at: null }, { applied: false })));
    renderPanel();

    expect(await screen.findByRole('button', { name: 'Cancelar execução' })).not.toHaveAttribute('aria-disabled');
  });

  it('409 state_already_applied: o texto da API no diálogo e a execução lida de novo', async () => {
    api.respond(
      GET,
      json(withState({ status: 'applying_state', finished_at: null }, { applied: false })),
      json(withState({ status: 'delivering', finished_at: null }, { applied: true })),
    );
    api.respond(CANCEL, problem(409, 'state_already_applied'));
    const { user } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Cancelar execução' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancelar execução' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar execução' }));

    expect(await within(dialog).findByText('Texto do servidor para state_already_applied.')).toBeInTheDocument();
    await waitFor(() => expect(api.callsTo(GET)).toHaveLength(2));
    await user.click(within(dialog).getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Cancelar execução' })).toHaveAccessibleDescription('O estado já foi aplicado.');
  });
});

describe('Painel da execução (épico 9): o Estado na gaveta do trace', () => {
  const FROZEN = {
    draft_revision: 5,
    components: {},
    definition: {
      schema_version: 6,
      kind: 'batch',
      settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
      parameters: [],
      root: { batch_source: null, inputs: [], nodes: [], output: { fields: [] } },
    },
  };
  const OPEN_TRACE = 'Abrir o trace de cliente_id 10 · item_seq 2';

  function stateNode(partial: Partial<NonNullable<Schemas['TraceState']>> | null, status: Schemas['NodeRunStatus'] = 'ok') {
    return {
      type: 'state',
      node_id: 'teto',
      status,
      state:
        partial === null
          ? null
          : { state_id: STATE_ID, state_name: 'Teto por cliente', key: { cliente_id: '10', item_seq: '2' }, before: '29.95', after: '0.00', version: 27, initial: false, applied: true, ...partial },
      values: {},
      warnings: [],
      error: null,
    };
  }

  function stored(level: Schemas['TraceLevel'], node: ReturnType<typeof stateNode>, status: Schemas['UnitRunStatus'] = 'ok'): Schemas['ExecutionRecord'] {
    return {
      blocked_by: null,
      execution_id: ID,
      trace_level: level,
      record_key: { cliente_id: '10', item_seq: '2' },
      status,
      input_hash: 'sha256:77b0db21bf50aa',
      output_hash: 'sha256:1c2d3e4f5a6b7c',
      outputs: { pontos_concedidos: '29.95' },
      trace: {
        status,
        record_key: { cliente_id: '10', item_seq: '2' },
        inputs: [],
        nodes: [node],
        outputs: { pontos_concedidos: '29.95' },
        input_hash: 'sha256:77b0db21bf50aa',
        output_hash: 'sha256:1c2d3e4f5a6b7c',
        error: null,
        warnings: [],
      } as Schemas['UnitRunTrace'],
    };
  }

  /** The state of the block, as `GET /v1/states/{id}` gives it: the type the drawer reads its values by. */
  function stateOf(valueType: Schemas['DataType'], scale: number | null): Schemas['State'] {
    return {
      id: STATE_ID,
      name: 'Teto por cliente',
      description: null,
      value_type: valueType,
      scale,
      key: [],
      initial_value: { kind: 'fixed', value: '0' },
      workflow: null,
      created_by: { id: HOLDER_ID, name: 'Ana Souza' },
      created_at: '2026-02-01T10:00:00Z',
      updated_at: '2026-02-01T10:00:00Z',
      current: null,
      keys_count: null,
      lock: null,
    };
  }

  function answer(record: Schemas['ExecutionRecord'], status: Schemas['UnitRunStatus'] = 'ok', state: Schemas['State'] | null = stateOf('decimal', 2)) {
    api = simulateApi([...OPERATOR_PERMISSIONS, 'traces.view']);
    if (state) api.respond(`GET /v1/states/${STATE_ID}`, json(state));
    api.respond(GET, json(withState()));
    api.respond(
      RECORDS,
      json({ items: [{ result_key: RESULT_KEY, record_key: { cliente_id: '10', item_seq: '2' }, status, error_node_id: null, error_code: null }], next_cursor: null }),
    );
    api.respond(RECORD, json(record));
    api.respond(DEFINITION, json(FROZEN));
  }

  it('um registro com a chave (10, 2): "29,95 → 0,00" e a versão 27', async () => {
    answer(stored('standard', stateNode({})));
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: OPEN_TRACE }));

    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
    const section = await within(drawer).findByRole('region', { name: 'Estado' });
    expect(within(section).getByText('Teto por cliente')).toBeInTheDocument();
    expect(within(section).getByText('(10, 2)')).toBeInTheDocument();
    expect(within(section).getByText('29,95 → 0,00')).toBeInTheDocument();
    expect(within(section).getByText('versão 27')).toBeInTheDocument();
    expect(within(section).queryByText('não aplicado')).not.toBeInTheDocument();
  });

  it('um registro com erro: "não aplicado" e "O registro deu erro, e o estado não mudou."', async () => {
    answer(stored('standard', stateNode({ after: null, version: null, applied: false }, 'error'), 'error'), 'error');
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: OPEN_TRACE }));

    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
    const section = await within(drawer).findByRole('region', { name: 'Estado' });
    expect(within(section).getByText('não aplicado')).toBeInTheDocument();
    expect(within(section).getByText('O registro deu erro, e o estado não mudou.')).toBeInTheDocument();
    expect(within(section).getByText('29,95 → —')).toBeInTheDocument();
    expect(within(section).queryByText(/versão/)).not.toBeInTheDocument();
  });

  it('o tipo do valor vem do estado, não da forma: um estado de texto com "1.5" sai como veio', async () => {
    answer(stored('standard', stateNode({ before: '1.5', after: '2' })), 'ok', stateOf('text', null));
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: OPEN_TRACE }));

    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
    const section = await within(drawer).findByRole('region', { name: 'Estado' });
    expect(await within(section).findByText('1.5 → 2')).toBeInTheDocument();
  });

  it('passa os símbolos do valor do estado ao componente do trace, com o tipo do estado', async () => {
    answer(stored('standard', stateNode({})));
    const renderRecordTrace = vi.fn(() => <p>trace do editor</p>);
    const { user } = renderPanel({ renderRecordTrace });
    await user.click(await screen.findByRole('button', { name: OPEN_TRACE }));

    expect(await screen.findByText('trace do editor')).toBeInTheDocument();
    await waitFor(() =>
    expect(renderRecordTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        symbols: [expect.objectContaining({ origin: 'state_value', node_id: 'teto', type: 'decimal', scale: 2, scope: 'outputs' })],
      }),
    ));
  });

  it('no nível mínimo, só a nota de sempre (o trace não foi guardado)', async () => {
    answer({ ...stored('minimal', stateNode({})), trace: null });
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: OPEN_TRACE }));

    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
    expect(await within(drawer).findByText('Esta execução guardou o trace mínimo.')).toBeInTheDocument();
    expect(within(drawer).queryByRole('region', { name: 'Estado' })).not.toBeInTheDocument();
  });

  it('um workflow sem bloco de Estado não ganha a seção na gaveta', async () => {
    answer(stored('standard', { ...stateNode(null, 'not_run') }));
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: OPEN_TRACE }));

    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
    await within(drawer).findByText('Hash das entradas');
    expect(within(drawer).queryByRole('region', { name: 'Estado' })).not.toBeInTheDocument();
  });
});
