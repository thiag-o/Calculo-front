// "Calcular" (draft and version) with a workflow that uses the result of another (E13-47, E13-48).
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, type Schemas } from '../../api';
import { FluxoRoot } from '../../design-system';
import { ComponentSimulationProvider } from '../component-instance';
import {
  MISSING_MESSAGE,
  ORIGIN_DEFINITION_ROUTE,
  ORIGIN_PLAN_ROUTE,
  ORIGIN_SIMULATE_ROUTE,
  missingResultResponse,
  originDefinition,
} from '../dependencies/missing-result/missing-result.test-support';
import { DraftEditorProvider } from '../draft';
import { UnitRunPanel } from './UnitRunPanel';
import { VersionUnitRun } from './VersionUnitRun';
import {
  API,
  DRAFT,
  DRAFT_WITH_SOURCES,
  RUN_ROUTE,
  TRACE_OK,
  WORKFLOW_ID,
  json,
  problem,
  session,
  simulateApi,
  testQueryClient,
  type SimulatedApi,
} from './unit-run.test-support';

vi.mock('monaco-editor/editor/editor.api', () => {
  throw new Error('Monaco não carrega no jsdom');
});

const VERSION_DEFINITION = `GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`;
const VERSION_RUN = `POST /v1/workflows/${WORKFLOW_ID}/versions/2/unit-runs`;
const CAN_SIMULATE = ['workflows.view', 'workflows.edit', 'simulations.run', 'executions.view', 'test_cases.edit'];
const CANNOT_SIMULATE = ['workflows.view', 'workflows.edit', 'test_cases.edit'];
const WAIT = { timeout: 3000 };

/** The contract example `UnitRunBlocked`: the nota 5 of the closing, which reaches an item of the origin with an error. */
const BLOCKED_MESSAGE = 'Um registro de Campanha de referência — origem usado aqui falhou.';
const TRACE_BLOCKED: Schemas['UnitRunTrace'] = {
  status: 'blocked',
  record_key: { nota_id: '5' },
  inputs: [],
  nodes: [],
  outputs: {},
  input_hash: 'sha256:44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a',
  output_hash: null,
  error: { path: null, node_id: 'itens', code: 'dependency_blocked', message: BLOCKED_MESSAGE, values: {} },
  warnings: [],
};
/** The nota 1 of the campaign: 94.28. */
const TRACE_NOTE_1: Schemas['UnitRunTrace'] = { ...TRACE_OK, record_key: { nota_id: '1' }, outputs: { pontos: '94.28' } };

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
  api.respond(ORIGIN_DEFINITION_ROUTE, json(originDefinition(DRAFT.definition)));
  api.respond(ORIGIN_PLAN_ROUTE, json({ items: [] }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mount(node: React.ReactNode, permissions: readonly string[]) {
  api.respond('GET /v1/session', json(session(undefined, permissions)));
  const queryClient = testQueryClient();
  queryClient.setQueryData(['session'], session(undefined, permissions));
  const user = userEvent.setup({ delay: null });
  render(
    <FluxoRoot theme="light">
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
  return user;
}

async function calculateDraft(permissions: readonly string[], openExecution?: (id: string) => void) {
  const panel = (
    <DraftEditorProvider draft={DRAFT_WITH_SOURCES} readOnly={false}>
      <UnitRunPanel />
    </DraftEditorProvider>
  );
  const user = mount(
    openExecution ? <ComponentSimulationProvider simulation={{ openExecution, canOpenExecution: true }}>{panel}</ComponentSimulationProvider> : panel,
    permissions,
  );
  await fillKey(user);
  await user.click(screen.getByRole('button', { name: 'Calcular' }));
  return user;
}

async function fillKey(user: UserEvent) {
  await user.click(await screen.findByRole('textbox', { name: 'nf_id' }));
  await user.paste('10');
  await user.click(screen.getByRole('textbox', { name: 'item_seq' }));
  await user.paste('1');
}

async function calculateVersion(permissions: readonly string[]) {
  api.respond(VERSION_DEFINITION, json({ draft_revision: 4, definition: DRAFT_WITH_SOURCES.definition }));
  const user = mount(<VersionUnitRun workflowId={WORKFLOW_ID} version={2} />, permissions);
  await fillKey(user);
  await user.click(screen.getByRole('button', { name: 'Calcular' }));
  return user;
}

/** The dialog of the origin, with its version read. */
async function openSimulation(user: UserEvent) {
  await user.click(await screen.findByRole('button', { name: 'Simular' }, WAIT));
  const dialog = await screen.findByRole('dialog', { name: 'Simular' });
  await within(dialog).findByText('Versão 1', {}, WAIT);
  return dialog;
}

const SIMULATION = { id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d09', status: 'pending', mode: 'simulation' };

describe.each([
  ['do rascunho', calculateDraft, RUN_ROUTE],
  ['da versão', calculateVersion, VERSION_RUN],
])('Calcular %s sem o resultado da origem', (_name, calculate, route) => {
  beforeEach(() => api.respond(route, missingResultResponse()));

  it('mostra a mensagem da API, a origem, a versão e o período, com Simular', async () => {
    await calculate(CAN_SIMULATE);

    const alert = await screen.findByRole('alert', {}, WAIT);
    expect(alert).toHaveTextContent('Não foi possível calcular');
    expect(alert).toHaveTextContent(MISSING_MESSAGE);
    expect(alert).toHaveTextContent('Campanha de referência — origem · v1');
    expect(alert).toHaveTextContent('periodo01/02/2026 a 28/02/2026');
    expect(screen.getByRole('button', { name: 'Simular' })).toBeInTheDocument();
    expect(screen.queryByText(/Peça a alguém/)).not.toBeInTheDocument();
  });

  it('sem simulations.run, não tem Simular e completa a mensagem', async () => {
    await calculate(CANNOT_SIMULATE);

    const alert = await screen.findByRole('alert', {}, WAIT);
    expect(alert).toHaveTextContent(`${MISSING_MESSAGE} Peça a alguém com permissão para simular.`);
    expect(screen.queryByRole('button', { name: 'Simular' })).not.toBeInTheDocument();
  });

  it('Simular abre a versão da origem com o período preenchido; cancelar devolve o foco ao botão', async () => {
    const user = await calculate(CAN_SIMULATE);
    const dialog = await openSimulation(user);

    expect(api.routes()).toContain(ORIGIN_DEFINITION_ROUTE);
    expect([...dialog.querySelectorAll<HTMLInputElement>('input[type="date"]')].map((input) => input.value)).toEqual(['2026-02-01', '2026-02-28']);
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Simular' })).toHaveFocus());
    expect(api.bodiesTo(ORIGIN_SIMULATE_ROUTE)).toEqual([]);
    expect(api.bodiesTo(route)).toHaveLength(1);
  });

  it('sem caminho para o painel, simular fecha o diálogo, avisa e não calcula sozinho', async () => {
    api.respond(ORIGIN_SIMULATE_ROUTE, json(SIMULATION, 202));
    const user = await calculate(CAN_SIMULATE);
    const dialog = await openSimulation(user);

    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    expect(await screen.findByText('Simulação criada. Calcule de novo quando ela terminar.', {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.bodiesTo(ORIGIN_SIMULATE_ROUTE)).toEqual([
      { version: 1, parameters: { periodo: { start: '2026-02-01', end: '2026-02-28' } } },
    ]);
    expect(api.bodiesTo(route)).toHaveLength(1);
  });
});

describe('Calcular do rascunho: depois de simular', () => {
  it('com o provedor do módulo, a pessoa vai ao painel da execução', async () => {
    api.respond(RUN_ROUTE, missingResultResponse());
    api.respond(ORIGIN_SIMULATE_ROUTE, json(SIMULATION, 202));
    const openExecution = vi.fn();
    const user = await calculateDraft(CAN_SIMULATE, openExecution);
    const dialog = await openSimulation(user);

    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    await waitFor(() => expect(openExecution).toHaveBeenCalledWith(SIMULATION.id), WAIT);
    expect(screen.queryByText(/Simulação criada/)).not.toBeInTheDocument();
  });

  it('um 409 de outro código continua como antes: a mensagem da API, sem origem e sem Simular', async () => {
    api.respond(RUN_ROUTE, problem(409, 'state_initial_value'));
    await calculateDraft(CAN_SIMULATE);

    const alert = await screen.findByRole('alert', {}, WAIT);
    expect(alert).toHaveTextContent('O valor inicial do estado não está disponível');
    expect(screen.queryByRole('button', { name: 'Simular' })).not.toBeInTheDocument();
    expect(screen.queryByText('Origem')).not.toBeInTheDocument();
  });
});

describe('Calcular do rascunho sem fonte do lote, sem o resultado da origem', () => {
  it('o envio do diálogo de Simular não calcula de novo', async () => {
    api.respond(RUN_ROUTE, missingResultResponse());
    api.respond(ORIGIN_SIMULATE_ROUTE, json(SIMULATION, 202));
    const user = mount(
      <DraftEditorProvider draft={DRAFT} readOnly={false}>
        <UnitRunPanel />
      </DraftEditorProvider>,
      CAN_SIMULATE,
    );
    await user.click(await screen.findByRole('button', { name: 'Calcular' }));
    const dialog = await openSimulation(user);

    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    expect(await screen.findByText('Simulação criada. Calcule de novo quando ela terminar.', {}, WAIT)).toBeInTheDocument();
    expect(api.bodiesTo(ORIGIN_SIMULATE_ROUTE)).toHaveLength(1);
    expect(api.bodiesTo(RUN_ROUTE)).toHaveLength(1);
  });
});

describe('Calcular: registro bloqueado (E13-48)', () => {
  it('a nota 1 dá 94,28 e deixa salvar como teste', async () => {
    api.respond(RUN_ROUTE, json(TRACE_NOTE_1));
    await calculateDraft(CAN_SIMULATE);

    const outputs = await screen.findByRole('region', { name: 'Saídas' }, WAIT);
    expect(outputs).toHaveTextContent('94,28');
    expect(screen.getByRole('button', { name: 'Salvar como teste' })).not.toHaveAttribute('aria-disabled');
  });

  it('a nota 5 aparece bloqueada, com a mensagem da API, sem saídas e sem virar teste', async () => {
    api.respond(RUN_ROUTE, json(TRACE_BLOCKED));
    await calculateDraft(CAN_SIMULATE);

    expect(await screen.findByText('Resultado do cálculo: bloqueado', {}, WAIT)).toBeInTheDocument();
    // The block of the example (`itens`) is not in this draft, so it is named by its id.
    expect(screen.getByText(`itens: ${BLOCKED_MESSAGE}`, { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Saídas' })).toHaveTextContent('Sem saídas: um registro da origem falhou.');
    expect(screen.getByRole('region', { name: 'Blocos' })).toHaveTextContent('Nenhum bloco rodou.');
    const save = screen.getByRole('button', { name: 'Salvar como teste' });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(save).toHaveAccessibleDescription('Só um registro calculado sem erro vira teste.');
  });
});

describe('Calcular: a mensagem do registro bloqueado não se repete', () => {
  it('quando o próprio bloco Fonte traz a falha, ela aparece só nele', async () => {
    // The same failure on a block of this draft.
    const error = { ...TRACE_BLOCKED.error!, node_id: 'produto' };
    api.respond(
      RUN_ROUTE,
      json({
        ...TRACE_BLOCKED,
        error,
        nodes: [
          { type: 'source', node_id: 'produto', status: 'error', values: {}, rows_found: 0, mode: 'linear', items_count: null, items_hash: null, items_truncated: null, items: null, warnings: [], error },
        ],
      }),
    );
    await calculateDraft(CAN_SIMULATE);

    await screen.findByText('Resultado do cálculo: bloqueado', {}, WAIT);
    expect(screen.getAllByText(BLOCKED_MESSAGE, { exact: false })).toHaveLength(1);
  });
});
