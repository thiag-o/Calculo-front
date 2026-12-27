import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorScreen } from '.';
import type { Schemas } from '../../api';
import { useTestRun } from '../../test-cases';
import { DRAFT, DraftProbe, SAVE_ROUTE, WORKFLOW_ID, DRAFT_ROUTE, ANALYSIS_ROUTE, draftWith, json, renderScreen, simulateApi } from '../draft/editor.test-support';
import { ANALYSIS_DELAY_MS } from '../draft';
import { TEST_RUN_DELAY_MS } from './useDraftTests';

const RUN_ROUTE = `POST /v1/workflows/${WORKFLOW_ID}/draft/test-runs`;
const SUBMITTER = ['workflows.view', 'workflows.edit', 'versions.submit'];

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A run of the draft at `revision` with every test passing. */
function passingRun(revision: number): Schemas['TestRun'] {
  return {
    target: { kind: 'draft', revision, version: null },
    ran_at: new Date().toISOString(),
    summary: { total: 1, passed: 1, failed: 0, invalid: 0 },
    results: [
      {
        test_case_id: '00000001-aaaa-4bbb-8ccc-dddddddddddd',
        name: 'PE com 2 unidades',
        origin: 'client',
        outcome: 'passed',
        problems: [],
        fields: [{ name: 'pontos', expected: '16.50', obtained: '16.50', equal: true }],
        record_status: 'ok',
        error: null,
        warnings: [],
        trace: null,
      },
    ],
  };
}

const PROBLEM: Schemas['WorkflowProblem'] = {
  code: 'unknown_variable',
  message: 'x não existe.',
  path: 'root.nodes[0].expression',
  node_id: 'calc_pontos',
  start: null,
  end: null,
  suggestion: null,
};

/** The analysis of the change after the save, with these problems. */
function analysisOf(problems: Schemas['WorkflowProblem'][]) {
  const { symbols, dependencies, order, groups, components, workflow_dependencies } = draftWith();
  return { problems, symbols, dependencies, order, groups, components, workflow_dependencies };
}

/**
 * The runs of the tests of a screen: each request is logged with the revision of its body and its signal. A revision in
 * `never` never answers (it only ends when the request is aborted); the others answer at once with their own revision.
 */
function trackedRuns(never: readonly number[], answer: (revision: number) => Schemas['TestRun'] = passingRun) {
  const requests: { revision: number; signal: AbortSignal }[] = [];
  const respond = async (request: Request) => {
    const { revision } = (await request.clone().json()) as { revision: number };
    requests.push({ revision, signal: request.signal });
    if (!never.includes(revision)) return json(answer(revision));
    return new Promise<Response>((_resolve, reject) => {
      request.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    });
  };
  return { requests, respond, aborted: () => requests.map((request) => request.signal.aborted) };
}

const formula = () => screen.getByRole('textbox', { name: 'Fórmula de Pontos' }) as HTMLTextAreaElement;
const pastThePause = () => vi.advanceTimersByTimeAsync(TEST_RUN_DELAY_MS + 50);

async function save(api: ReturnType<typeof simulateApi>, count: number, expression: string) {
  fireEvent.change(formula(), { target: { value: expression } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar agora' }));
  await waitFor(() => expect(api.callCount(SAVE_ROUTE)).toBe(count));
}

const saves = (...revisions: number[]) => revisions.map((revision) => json(draftWith({ revision, expression: String(revision) })));

/** Another place that watches the run of the revision the editor opened on (like a panel kept open beside the editor). */
function OldRunObserver() {
  useTestRun(WORKFLOW_ID, { kind: 'draft', revision: DRAFT.revision });
  return null;
}

function open(api: ReturnType<typeof simulateApi>, strict = false, observeOldRun = false) {
  const screenElement = (
    <>
      <EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} canvas={<DraftProbe />} />
      {observeOldRun ? <OldRunObserver /> : null}
    </>
  );
  const rendered = renderScreen(strict ? <StrictMode>{screenElement}</StrictMode> : screenElement);
  return { ...rendered, api };
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

describe('Editor › as rodadas de testes do rascunho', () => {
  it('com problema que bloqueia os testes a rodada não é pedida; quando ele sai, o pedido sai (D329)', async () => {
    const problems: Schemas['WorkflowProblem'][] = [
      { code: 'unknown_variable', message: 'x não existe.', path: 'root.nodes[0].expression', node_id: 'calc_pontos', start: null, end: null, suggestion: null },
    ];
    const api = simulateApi(SUBMITTER);
    api.respond(DRAFT_ROUTE, json(draftWith({ problems })));
    const runs = trackedRuns([]);
    api.respond(RUN_ROUTE, runs.respond);
    api.respond(SAVE_ROUTE, json(draftWith({ revision: 4, expression: '4', problems: [] })));
    open(api);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await pastThePause();
    expect(runs.requests).toEqual([]);

    await save(api, 1, 'valor_item * 2');
    await pastThePause();

    await waitFor(() => expect(runs.requests.map((request) => request.revision)).toEqual([4]));
  });

  it.each([
    ['sem problema, ela roda mesmo que a edição seguinte já tenha um', [], [PROBLEM], [3, 4]],
    ['com problema, ela não roda mesmo que a edição seguinte já esteja certa', [PROBLEM], [], [3]],
  ])('a rodada automática olha os problemas da revisão pedida: %s', async (_case, saved, newer, revisions) => {
    const api = simulateApi(SUBMITTER);
    api.respond(DRAFT_ROUTE, json(draftWith()));
    const runs = trackedRuns([]);
    api.respond(RUN_ROUTE, runs.respond);
    let answerSave: (response: Response) => void = () => undefined;
    api.respond(SAVE_ROUTE, () => new Promise<Response>((resolve) => (answerSave = resolve)));
    api.respond(ANALYSIS_ROUTE, json(analysisOf(newer)));
    open(api);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await waitFor(() => expect(runs.requests).toHaveLength(1));
    await save(api, 1, 'valor_item * 2');

    // The next change is analyzed while the save is still on the way: its problems are newer than the saved revision.
    fireEvent.change(formula(), { target: { value: 'valor_item * 3' } });
    await vi.advanceTimersByTimeAsync(ANALYSIS_DELAY_MS + 50);
    await waitFor(() => expect(api.callCount(ANALYSIS_ROUTE)).toBeGreaterThan(0));
    answerSave(json(draftWith({ revision: 4, expression: 'valor_item * 2', problems: saved })));
    await pastThePause();

    expect(runs.requests.map((request) => request.revision)).toEqual(revisions);
  });

  it('uma rodada que nunca responde não prende a seguinte: o salvamento cancela a rodada e o resultado novo aparece', async () => {
    const api = simulateApi(SUBMITTER);
    const runs = trackedRuns([DRAFT.revision]);
    api.respond(RUN_ROUTE, runs.respond);
    api.respond(SAVE_ROUTE, ...saves(4));
    open(api);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await waitFor(() => expect(api.callCount(RUN_ROUTE)).toBe(1));
    const bar = screen.getByRole('banner');
    expect(within(bar).getByRole('button', { name: /Rodar testes/ })).toHaveAttribute('aria-busy', 'true');

    await save(api, 1, 'valor_item * 2');
    await pastThePause();

    await waitFor(() => expect(runs.requests.map((request) => request.revision)).toEqual([DRAFT.revision, 4]));
    expect(runs.aborted()).toEqual([true, false]);
    await waitFor(() => expect(within(bar).getByRole('button', { name: 'Rodar testes' })).not.toHaveAttribute('aria-busy'));
    expect(screen.queryByText(/Não foi possível/)).toBeNull();
  });

  it('com três salvamentos seguidos, só a última rodada fica no ar; as outras têm o sinal abortado e nada aparece como erro', async () => {
    const api = simulateApi(SUBMITTER);
    const runs = trackedRuns([DRAFT.revision, 4, 5, 6]);
    api.respond(RUN_ROUTE, runs.respond);
    api.respond(SAVE_ROUTE, ...saves(4, 5, 6));
    open(api);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await waitFor(() => expect(api.callCount(RUN_ROUTE)).toBe(1));

    for (const [count, expression] of [[1, 'a'], [2, 'b'], [3, 'c']] as const) {
      await save(api, count, expression);
      await pastThePause();
      await waitFor(() => expect(runs.requests).toHaveLength(count + 1));
    }

    expect(runs.requests.map((request) => request.revision)).toEqual([DRAFT.revision, 4, 5, 6]);
    expect(runs.aborted()).toEqual([true, true, true, false]);
    expect(screen.queryByText(/Não foi possível/)).toBeNull();
  });

  it('sair do editor com uma rodada no ar e outra na pausa cancela as duas e não envia mais nada', async () => {
    const api = simulateApi(SUBMITTER);
    const runs = trackedRuns([DRAFT.revision]);
    api.respond(RUN_ROUTE, runs.respond);
    api.respond(SAVE_ROUTE, ...saves(4));
    const { unmount } = open(api);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await waitFor(() => expect(api.callCount(RUN_ROUTE)).toBe(1));
    await save(api, 1, 'valor_item * 2');

    unmount();
    await pastThePause();

    expect(runs.requests).toHaveLength(1);
    expect(runs.aborted()).toEqual([true]);
    expect(api.callCount(RUN_ROUTE)).toBe(1);
  });

  it('no StrictMode a rodada cancelada na primeira limpeza roda na segunda montagem, uma vez', async () => {
    const api = simulateApi(SUBMITTER);
    const runs = trackedRuns([]);
    api.respond(RUN_ROUTE, runs.respond);
    open(api, true);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });

    await waitFor(() => expect(runs.requests.length).toBeGreaterThan(0));
    await pastThePause();
    expect(runs.requests.at(-1)).toMatchObject({ revision: DRAFT.revision });
    expect(runs.requests.at(-1)!.signal.aborted).toBe(false);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Rodar testes' })).not.toHaveAttribute('aria-busy'));
  });

  it('o diálogo Enviar para revisão, aberto na troca de revisão, acaba com o resultado da rodada da revisão nova', async () => {
    const api = simulateApi(SUBMITTER);
    const runs = trackedRuns([DRAFT.revision]);
    api.respond(RUN_ROUTE, runs.respond);
    api.respond(SAVE_ROUTE, ...saves(4));
    const { user } = open(api);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await waitFor(() => expect(api.callCount(RUN_ROUTE)).toBe(1));

    await save(api, 1, 'valor_item * 2');
    await user.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Enviar para revisão' }));
    const dialog = await screen.findByRole('dialog', { name: 'Enviar para revisão' });
    expect(within(dialog).getByText(/Os testes rodam de novo no envio/)).toBeInTheDocument();
    await pastThePause();

    expect(await within(dialog).findByRole('status')).toHaveTextContent('1 passando');
    expect(runs.aborted()).toEqual([true, false]);
  });

  it('Rodar testes enquanto a rodada da revisão está no ar não manda outra: o botão está ocupado e a rodada em andamento segue', async () => {
    const api = simulateApi(SUBMITTER);
    const runs = trackedRuns([DRAFT.revision]);
    api.respond(RUN_ROUTE, runs.respond);
    const { user } = open(api);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await waitFor(() => expect(api.callCount(RUN_ROUTE)).toBe(1));

    await user.click(within(screen.getByRole('banner')).getByRole('button', { name: /Rodar testes/ }));

    expect(api.callCount(RUN_ROUTE)).toBe(1);
    expect(runs.aborted()).toEqual([false]);
  });

  it('com outro observador na chave da rodada antiga, o salvamento ainda aborta a chamada dela', async () => {
    const api = simulateApi(SUBMITTER);
    const runs = trackedRuns([DRAFT.revision]);
    api.respond(RUN_ROUTE, runs.respond);
    api.respond(SAVE_ROUTE, ...saves(4));
    open(api, false, true);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await waitFor(() => expect(api.callCount(RUN_ROUTE)).toBe(1));

    await save(api, 1, 'valor_item * 2');
    await pastThePause();

    await waitFor(() => expect(runs.requests.map((request) => request.revision)).toEqual([DRAFT.revision, 4]));
    expect(runs.aborted()).toEqual([true, false]);
  });

  it('Rodar testes clicado na pausa de 400 ms roda na hora e a pausa não manda a mesma revisão de novo', async () => {
    const api = simulateApi(SUBMITTER);
    const runs = trackedRuns([]);
    api.respond(RUN_ROUTE, runs.respond);
    api.respond(SAVE_ROUTE, ...saves(4));
    const { user } = open(api);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    const bar = screen.getByRole('banner');
    await waitFor(() => expect(runs.requests).toHaveLength(1));
    await waitFor(() => expect(within(bar).getByRole('button', { name: 'Rodar testes' })).not.toHaveAttribute('aria-busy'));
    await save(api, 1, 'valor_item * 2');

    await user.click(within(bar).getByRole('button', { name: 'Rodar testes' }));
    await waitFor(() => expect(runs.requests.map((request) => request.revision)).toEqual([DRAFT.revision, 4]));
    await waitFor(() => expect(within(bar).getByRole('button', { name: 'Rodar testes' })).not.toHaveAttribute('aria-busy'));
    await pastThePause();

    expect(runs.requests.map((request) => request.revision)).toEqual([DRAFT.revision, 4]);
  });
});

describe('Editor › o prazo da rodada do rascunho', () => {
  const DEADLINE_MS = 60_000;
  const MESSAGE = 'A rodada demorou demais. Rode de novo.';
  const failingRun = (revision: number): Schemas['TestRun'] => {
    const run = passingRun(revision);
    return { ...run, summary: { total: 1, passed: 0, failed: 1, invalid: 0 }, results: run.results.map((result) => ({ ...result, outcome: 'failed' as const })) };
  };

  it('sem resposta em 60 s, a rodada é abortada e vira um erro da rodada: a mensagem aparece, Rodar testes é liberado e o último resultado continua valendo', async () => {
    const api = simulateApi(SUBMITTER);
    const runs = trackedRuns([4], failingRun);
    api.respond(RUN_ROUTE, runs.respond);
    api.respond(SAVE_ROUTE, ...saves(4));
    const { user } = open(api);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    const bar = screen.getByRole('banner');
    expect(await within(bar).findByText('Resolva 1 teste para enviar')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Testes' }));
    await save(api, 1, 'valor_item * 2');
    await pastThePause();
    await waitFor(() => expect(runs.requests).toHaveLength(2));
    expect(within(bar).getByRole('button', { name: /Rodar testes/ })).toHaveAttribute('aria-busy', 'true');

    await vi.advanceTimersByTimeAsync(DEADLINE_MS);

    expect(await screen.findByText(MESSAGE)).toBeInTheDocument();
    expect(runs.aborted()).toEqual([false, true]);
    await waitFor(() => expect(within(bar).getByRole('button', { name: 'Rodar testes' })).not.toHaveAttribute('aria-busy'));
    expect(within(bar).getByText('Resolva 1 teste para enviar')).toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: 'Rodar testes' }));
    await waitFor(() => expect(runs.requests).toHaveLength(3));
  });

  it('o diálogo Enviar para revisão, depois do prazo, segue sem resultado e deixa enviar: o aviso de que os testes rodam no envio fica', async () => {
    const api = simulateApi(SUBMITTER);
    const runs = trackedRuns([DRAFT.revision]);
    api.respond(RUN_ROUTE, runs.respond);
    const { user } = open(api);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await waitFor(() => expect(runs.requests).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(DEADLINE_MS);
    await waitFor(() => expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Rodar testes' })).not.toHaveAttribute('aria-busy'));

    await user.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Enviar para revisão' }));

    const dialog = await screen.findByRole('dialog', { name: 'Enviar para revisão' });
    expect(within(dialog).getByText(/Os testes rodam de novo no envio/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('status')).toBeNull();
  });

  it('uma rodada nova limpa a mensagem do prazo', async () => {
    const api = simulateApi(SUBMITTER);
    const runs = trackedRuns([DRAFT.revision]);
    api.respond(RUN_ROUTE, runs.respond);
    api.respond(SAVE_ROUTE, ...saves(4));
    const { user } = open(api);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await user.click(screen.getByRole('tab', { name: 'Testes' }));
    await waitFor(() => expect(runs.requests).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(DEADLINE_MS);
    expect(await screen.findByText(MESSAGE)).toBeInTheDocument();

    await save(api, 1, 'valor_item * 2');
    await pastThePause();

    await waitFor(() => expect(screen.queryByText(MESSAGE)).toBeNull());
    expect(await screen.findByText('1 passando', { exact: false })).toBeInTheDocument();
  });

  it('salvar de novo cancela a rodada em silêncio e a rodada nova tem os seus próprios 60 s', async () => {
    const api = simulateApi(SUBMITTER);
    const runs = trackedRuns([DRAFT.revision, 4]);
    api.respond(RUN_ROUTE, runs.respond);
    api.respond(SAVE_ROUTE, ...saves(4));
    const { user } = open(api);
    await screen.findByRole('textbox', { name: 'Fórmula de Pontos' });
    await user.click(screen.getByRole('tab', { name: 'Testes' }));
    await waitFor(() => expect(runs.requests).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(50_000);
    await save(api, 1, 'valor_item * 2');
    await pastThePause();
    await waitFor(() => expect(runs.requests).toHaveLength(2));
    expect(runs.aborted()).toEqual([true, false]);

    await vi.advanceTimersByTimeAsync(20_000);
    expect(screen.queryByText(MESSAGE)).toBeNull();
    await vi.advanceTimersByTimeAsync(DEADLINE_MS);

    expect(await screen.findByText(MESSAGE)).toBeInTheDocument();
  });
});
