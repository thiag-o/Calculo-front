import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorScreen, type EditorScreenProps } from '.';
import type { Schemas } from '../../api';
import { SAVE_DELAY_MS } from '../draft';
import {
  ANALYSIS_ROUTE,
  DRAFT,
  DraftProbe,
  SAVE_ROUTE,
  TYPE_MISMATCH,
  VIEWER_PERMISSIONS,
  WORKFLOW,
  WORKFLOW_ID,
  WORKFLOW_ROUTE,
  draftWith,
  json,
  pendingResponse,
  problem,
  renderScreen,
  simulateApi,
  type SimulatedApi,
} from '../draft/editor.test-support';
import { TEST_RUN_DELAY_MS } from './useDraftTests';

const RUN_ROUTE = `POST /v1/workflows/${WORKFLOW_ID}/draft/test-runs`;
const SUBMIT_ROUTE = `POST /v1/workflows/${WORKFLOW_ID}/versions`;
const DIFF_ROUTE = `GET /v1/workflows/${WORKFLOW_ID}/draft/diff`;
/** The Configurador: edits the draft and sends it to review. */
const SUBMITTER = ['workflows.view', 'workflows.edit', 'versions.submit'];
const CARLA = { id: '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d0e', name: 'Carla Dias' };

function result(name: string, outcome: Schemas['TestOutcome'], index: number): Schemas['TestResult'] {
  const failed = outcome === 'failed';
  return {
    test_case_id: `0000000${index}-aaaa-4bbb-8ccc-dddddddddddd`,
    name,
    origin: 'client',
    outcome,
    problems: [],
    fields: [{ name: 'pontos', expected: '16.50', obtained: failed ? '18.75' : '16.50', equal: !failed }],
    record_status: 'ok',
    error: null,
    warnings: [],
    trace: null,
  };
}

/** A run of the draft at `revision`: "4 passando · 1 falhando" by default. */
function runOf(revision: number, failing = 1): Schemas['TestRun'] {
  const results = [
    result('PE com 2 unidades', failing > 0 ? 'failed' : 'passed', 1),
    result('SP com 12 unidades', 'passed', 2),
    result('RJ sem desconto', 'passed', 3),
    result('MG com bônus', 'passed', 4),
    result('BA no limite', 'passed', 5),
  ];
  return {
    target: { kind: 'draft', revision, version: null },
    ran_at: new Date().toISOString(),
    summary: { total: 5, passed: 5 - failing, failed: failing, invalid: 0 },
    results,
  };
}

function version(number: number): Schemas['WorkflowVersion'] {
  return {
    workflow_id: WORKFLOW_ID,
    workflow: { id: WORKFLOW_ID, name: WORKFLOW.name },
    number,
    status: 'in_review',
    message: 'Ajusta fator da categoria A para 0,20',
    draft_revision: DRAFT.revision,
    base_version: 1,
    submitted_by: CARLA,
    submitted_at: '2026-11-21T15:00:00Z',
    decision: null,
    published_by: null,
    published_at: null,
    superseded_by: null,
    superseded_at: null,
    test_run: { ran_at: '2026-11-21T15:00:00Z', total: 5, passed: 5, failed: 0, invalid: 0 },
    test_changes: { total: 0, client_expected_changed: 0 },
  };
}

let api: SimulatedApi;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function openEditor(permissions: readonly string[], props: Partial<EditorScreenProps> = {}) {
  api = simulateApi(permissions);
  return renderScreen(<EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} canvas={<DraftProbe />} {...props} />);
}

const bar = () => screen.getByRole('banner');
const submitButton = () => within(bar()).getByRole('button', { name: 'Enviar para revisão' });
const formula = () => screen.getByRole('textbox', { name: 'Fórmula de Pontos' }) as HTMLTextAreaElement;

async function openTestsTab(user: ReturnType<typeof renderScreen>['user']) {
  await user.click(screen.getByRole('tab', { name: 'Testes' }));
  return screen.getByRole('tabpanel');
}

describe('Editor › barra: a versão do rascunho', () => {
  it('mostra "Rascunho" e "baseado na v1" (a versão publicada)', async () => {
    openEditor(SUBMITTER);
    await screen.findByRole('region', { name: 'Editor de Pontuação de exemplo' });

    expect(within(bar()).getByText('Rascunho')).toBeInTheDocument();
    expect(await within(bar()).findByText('baseado na v1')).toHaveClass('fc-editor-based-on');
  });

  it('sem versão publicada, só "Rascunho"', async () => {
    api = simulateApi(SUBMITTER);
    api.respond(WORKFLOW_ROUTE, json({ ...WORKFLOW, published_version: null }));
    renderScreen(<EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} canvas={<DraftProbe />} />);
    await screen.findByRole('region', { name: 'Editor de Pontuação de exemplo' });

    expect(within(bar()).getByText('Rascunho')).toBeInTheDocument();
    expect(within(bar()).queryByText(/baseado na/)).not.toBeInTheDocument();
  });

  it('Rodar testes e Enviar para revisão ficam depois de Executar lote; Enviar para revisão é o principal', async () => {
    openEditor([...SUBMITTER, 'executions.trigger']);
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision, 0)));
    await screen.findByRole('region', { name: 'Editor de Pontuação de exemplo' });
    // `onOpenExecution` is not passed here: Executar lote has its own tests; only the two new buttons are checked.
    const run = within(bar()).getByRole('button', { name: 'Rodar testes' });
    await waitFor(() => expect(submitButton()).not.toHaveAttribute('aria-disabled'));
    expect(run).toHaveClass('fc-button-secondary');
    expect(submitButton()).toHaveClass('fc-button-primary');
    expect(run.compareDocumentPosition(submitButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('Editor › Enviar para revisão desabilitado com o motivo', () => {
  it('com 1 problema no rascunho aberto, só o problema entra no motivo: os testes nem são pedidos (D329)', async () => {
    api = simulateApi(SUBMITTER);
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/draft`, json(draftWith({ problems: [TYPE_MISMATCH] })));
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision)));
    renderScreen(<EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} canvas={<DraftProbe />} />);

    expect(await screen.findByText('Resolva 1 problema para enviar')).toBeInTheDocument();
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');
    expect(submitButton()).toHaveAccessibleDescription('Resolva 1 problema para enviar');
    expect(api.callCount(RUN_ROUTE)).toBe(0);
  });

  it('"A versão 2 ainda está em revisão." com uma versão aberta', async () => {
    api = simulateApi(SUBMITTER);
    api.respond(WORKFLOW_ROUTE, json({ ...WORKFLOW, open_version: { number: 2, status: 'in_review' } }));
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision, 0)));
    renderScreen(<EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} canvas={<DraftProbe />} />);

    expect(await screen.findByText('A versão 2 ainda está em revisão.')).toBeInTheDocument();
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');
  });

  it('os problemas e os testes vêm antes da versão aberta', async () => {
    api = simulateApi(SUBMITTER);
    api.respond(WORKFLOW_ROUTE, json({ ...WORKFLOW, open_version: { number: 2, status: 'in_review' } }));
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision)));
    renderScreen(<EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} canvas={<DraftProbe />} />);

    expect(await screen.findByText('Resolva 1 teste para enviar')).toBeInTheDocument();
    expect(screen.queryByText('A versão 2 ainda está em revisão.')).not.toBeInTheDocument();
  });

  it('"Salvando…" enquanto o rascunho é salvo', async () => {
    openEditor(SUBMITTER);
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision, 0)));
    const pending = pendingResponse(() => json(draftWith({ revision: 4, expression: 'valor_item' })));
    api.respond(SAVE_ROUTE, pending.promise);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await waitFor(() => expect(submitButton()).not.toHaveAttribute('aria-disabled'));

    fireEvent.change(formula(), { target: { value: 'valor_item' } });
    // A change waiting for its save already counts: what would be sent is not saved yet.
    expect(submitButton()).toHaveAccessibleDescription('Salvando…');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar agora' }));
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');
    expect(submitButton()).toHaveAccessibleDescription('Salvando…');

    pending.release();
    await waitFor(() => expect(submitButton()).not.toHaveAttribute('aria-disabled'));
  });

  it('sem versions.submit, o botão não aparece (Rodar testes continua)', async () => {
    openEditor(['workflows.view', 'workflows.edit']);
    await screen.findByRole('region', { name: 'Editor de Pontuação de exemplo' });

    expect(within(bar()).queryByRole('button', { name: 'Enviar para revisão' })).not.toBeInTheDocument();
    expect(within(bar()).getByRole('button', { name: 'Rodar testes' })).toBeInTheDocument();
  });
});

describe('Editor › Rodar testes e a aba Testes', () => {
  it('os testes rodam sozinhos ao abrir, na revisão do rascunho, e a aba mostra "4 passando · 1 falhando"', async () => {
    api = simulateApi(SUBMITTER);
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision)));
    const { user } = renderScreen(<EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} canvas={<DraftProbe />} />);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });

    await waitFor(() => expect(api.callCount(RUN_ROUTE)).toBe(1));
    expect(api.bodiesTo(RUN_ROUTE)).toEqual([{ revision: DRAFT.revision }]);

    const panel = await openTestsTab(user);
    expect(await within(panel).findByText(/^4 passando · 1 falhando/)).toBeInTheDocument();
    expect(within(panel).getByText('pontos: Esperado 16,50 · Obtido 18,75')).toBeInTheDocument();
    // No second "Rodar testes": the one of the bar runs them (estilos.md §16).
    expect(within(panel).queryByRole('button', { name: 'Rodar testes' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Rodar testes' })).toHaveLength(1);
  });

  it('Rodar testes da barra roda de novo e atualiza a aba', async () => {
    api = simulateApi(SUBMITTER);
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision)), json(runOf(DRAFT.revision, 0)));
    const { user } = renderScreen(<EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} canvas={<DraftProbe />} />);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    const panel = await openTestsTab(user);
    expect(await within(panel).findByText(/^4 passando · 1 falhando/)).toBeInTheDocument();

    await user.click(within(bar()).getByRole('button', { name: 'Rodar testes' }));

    expect(await within(panel).findByText(/^5 passando/)).toBeInTheDocument();
    expect(api.callCount(RUN_ROUTE)).toBe(2);
    await waitFor(() => expect(submitButton()).not.toHaveAttribute('aria-disabled'));
  });

  it('roda sozinho 400 ms depois de um salvamento, na revisão nova', async () => {
    api = simulateApi(SUBMITTER);
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision)), json(runOf(4, 0)));
    api.respond(SAVE_ROUTE, json(draftWith({ revision: 4, expression: 'valor_item * 2' })));
    renderScreen(<EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} canvas={<DraftProbe />} />);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await waitFor(() => expect(api.callCount(RUN_ROUTE)).toBe(1));
    expect(await screen.findByText('Resolva 1 teste para enviar')).toBeInTheDocument();

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    fireEvent.change(formula(), { target: { value: 'valor_item * 2' } });
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS));
    // Only the promises of the save run here (vi.waitFor would move the fake clock past the 400 ms).
    for (let turn = 0; turn < 20 && api.callCount(SAVE_ROUTE) === 0; turn += 1) await act(() => vi.advanceTimersByTimeAsync(0));
    expect(api.callCount(SAVE_ROUTE)).toBe(1);
    for (let turn = 0; turn < 5; turn += 1) await act(() => vi.advanceTimersByTimeAsync(0));

    await act(() => vi.advanceTimersByTimeAsync(TEST_RUN_DELAY_MS - 1));
    expect(api.calledTimes(RUN_ROUTE)).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(1));
    await vi.waitFor(() => expect(api.callCount(RUN_ROUTE)).toBe(2));
    expect(api.bodiesTo(RUN_ROUTE)[1]).toEqual({ revision: 4 });

    vi.useRealTimers();
    await waitFor(() => expect(screen.queryByText('Resolva 1 teste para enviar')).not.toBeInTheDocument());
  });

  it('um rascunho com problemas não roda: o teste que falhava antes continua contando, e Rodar testes mostra o 409', async () => {
    api = simulateApi(SUBMITTER);
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision)), problem(409, 'draft_has_problems', { problems: [TYPE_MISMATCH] }));
    api.respond(SAVE_ROUTE, json(draftWith({ revision: 4, expression: 'categoria', problems: [TYPE_MISMATCH] })));
    const { user } = renderScreen(<EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} canvas={<DraftProbe />} />);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    expect(await screen.findByText('Resolva 1 teste para enviar')).toBeInTheDocument();

    fireEvent.change(formula(), { target: { value: 'categoria' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar agora' }));

    expect(await screen.findByText('Resolva 1 problema e 1 teste para enviar')).toBeInTheDocument();
    // Past the pause after the save: the run is not asked for by itself (D329).
    await new Promise((resolve) => setTimeout(resolve, TEST_RUN_DELAY_MS + 100));
    expect(api.callCount(RUN_ROUTE)).toBe(1);
    await user.click(screen.getByRole('button', { name: 'Rodar testes' }));
    await waitFor(() => expect(api.callCount(RUN_ROUTE)).toBe(2));
    const panel = await openTestsTab(user);
    expect(await within(panel).findByText('Texto do servidor para draft_has_problems.')).toBeInTheDocument();
    expect(screen.getByText('Resolva 1 problema e 1 teste para enviar')).toBeInTheDocument();
  });

  it('"Abrir em Testes" abre a tela Testes do workflow', async () => {
    const onOpenTests = vi.fn();
    api = simulateApi(SUBMITTER);
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision)));
    const { user } = renderScreen(<EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} canvas={<DraftProbe />} onOpenTests={onOpenTests} />);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    const panel = await openTestsTab(user);

    await user.click(within(panel).getByRole('button', { name: 'Abrir em Testes' }));
    expect(onOpenTests).toHaveBeenCalledTimes(1);
  });
});

describe('Editor › o envio', () => {
  it('envia {revision, message} e abre a nota "Versão 2 enviada para revisão." com o link para a versão', async () => {
    const onOpenVersion = vi.fn();
    api = simulateApi(SUBMITTER);
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision, 0)));
    api.respond(DIFF_ROUTE, json({ from: { kind: 'version', revision: 2, version: 1 }, to: { kind: 'draft', revision: 3, version: null }, changes: [], tests: [] }));
    api.respond(SUBMIT_ROUTE, json(version(2), 201));
    const { user } = renderScreen(
      <EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} canvas={<DraftProbe />} onOpenVersion={onOpenVersion} />,
    );
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await waitFor(() => expect(submitButton()).not.toHaveAttribute('aria-disabled'));
    // After the send the workflow has the version open.
    api.respond(WORKFLOW_ROUTE, json({ ...WORKFLOW, open_version: { number: 2, status: 'in_review' } }));

    await user.click(submitButton());
    const dialog = await screen.findByRole('dialog', { name: 'Enviar para revisão' });
    expect(within(dialog).getByText(/^5 passando/)).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Mensagem' }), 'Ajusta fator da categoria A para 0,20');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar para revisão' }));

    const note = await screen.findByText('Versão 2 enviada para revisão.', { exact: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.bodiesTo(SUBMIT_ROUTE)).toEqual([{ revision: DRAFT.revision, message: 'Ajusta fator da categoria A para 0,20' }]);
    await user.click(within(note.closest('.fc-notice') as HTMLElement).getByRole('button', { name: 'Abrir versão' }));
    expect(onOpenVersion).toHaveBeenCalledWith(2);
    expect(await screen.findByText('A versão 2 ainda está em revisão.')).toBeInTheDocument();
  });

  it('o 409 version_open mostra o texto da API e o diálogo fica', async () => {
    api = simulateApi(SUBMITTER);
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision, 0)));
    api.respond(DIFF_ROUTE, json({ from: null, to: { kind: 'draft', revision: 3, version: null }, changes: [], tests: [] }));
    api.respond(SUBMIT_ROUTE, problem(409, 'version_open', { open_version: { number: 2, status: 'in_review' } }));
    const { user } = renderScreen(<EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} canvas={<DraftProbe />} />);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await waitFor(() => expect(submitButton()).not.toHaveAttribute('aria-disabled'));

    await user.click(submitButton());
    const dialog = await screen.findByRole('dialog', { name: 'Enviar para revisão' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Mensagem' }), 'Ajusta fator');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar para revisão' }));

    expect(await within(dialog).findByText('Texto do servidor para version_open.')).toBeInTheDocument();
  });

  it('Cancelar fecha o diálogo e devolve o foco ao botão', async () => {
    api = simulateApi(SUBMITTER);
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision, 0)));
    api.respond(DIFF_ROUTE, json({ from: null, to: { kind: 'draft', revision: 3, version: null }, changes: [], tests: [] }));
    const { user } = renderScreen(<EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} canvas={<DraftProbe />} />);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await waitFor(() => expect(submitButton()).not.toHaveAttribute('aria-disabled'));

    await user.click(submitButton());
    const dialog = await screen.findByRole('dialog', { name: 'Enviar para revisão' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(submitButton()).toHaveFocus();
    expect(api.callCount(SUBMIT_ROUTE)).toBe(0);
  });
});

describe('Editor › só leitura', () => {
  it('sem workflows.edit: "Só leitura", Rodar testes e a aba Testes; sem Enviar para revisão', async () => {
    api = simulateApi(VIEWER_PERMISSIONS);
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision)));
    const { user } = renderScreen(<EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} canvas={<DraftProbe />} />);
    await screen.findByRole('region', { name: 'Editor de Pontuação de exemplo' });

    expect(within(bar()).getByText('Só leitura')).toBeInTheDocument();
    expect(await within(bar()).findByText('baseado na v1')).toBeInTheDocument();
    expect(within(bar()).queryByRole('button', { name: 'Enviar para revisão' })).not.toBeInTheDocument();
    expect(within(bar()).getByRole('button', { name: 'Rodar testes' })).toBeInTheDocument();
    const panel = await openTestsTab(user);
    expect(await within(panel).findByText(/^4 passando · 1 falhando/)).toBeInTheDocument();
    expect(api.callCount(ANALYSIS_ROUTE)).toBe(0);
  });
});

describe('Editor › Simular desabilitado com o motivo', () => {
  const SIMULATOR = [...SUBMITTER, 'simulations.run'];
  const simulateButton = () => within(bar()).getByRole('button', { name: 'Simular' });

  it('"Resolva 1 problema para simular." com 1 problema no rascunho', async () => {
    api = simulateApi(SIMULATOR);
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/draft`, json(draftWith({ problems: [TYPE_MISMATCH] })));
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision, 0)));
    renderScreen(<EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} onOpenExecution={() => {}} canvas={<DraftProbe />} />);

    await screen.findByRole('region', { name: 'Editor de Pontuação de exemplo' });
    await waitFor(() => expect(simulateButton()).toHaveAttribute('aria-disabled', 'true'));
    expect(simulateButton()).toHaveAccessibleDescription('Resolva 1 problema para simular.');
    expect(simulateButton()).toHaveClass('fc-button-secondary');
  });

  it('"Salvando…" enquanto o rascunho é salvo, e volta a habilitar depois', async () => {
    openEditor(SIMULATOR, { onOpenExecution: () => {} });
    api.respond(RUN_ROUTE, json(runOf(DRAFT.revision, 0)));
    const pending = pendingResponse(() => json(draftWith({ revision: 4, expression: 'valor_item' })));
    api.respond(SAVE_ROUTE, pending.promise);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await waitFor(() => expect(simulateButton()).not.toHaveAttribute('aria-disabled'));

    fireEvent.change(formula(), { target: { value: 'valor_item' } });
    expect(simulateButton()).toHaveAttribute('aria-disabled', 'true');
    expect(simulateButton()).toHaveAccessibleDescription('Salvando…');

    fireEvent.click(screen.getByRole('button', { name: 'Salvar agora' }));
    pending.release();
    await waitFor(() => expect(simulateButton()).not.toHaveAttribute('aria-disabled'));
  });
});
