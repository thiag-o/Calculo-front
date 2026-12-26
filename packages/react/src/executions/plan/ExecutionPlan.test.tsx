import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WORKFLOW_ID, json, problem, renderScreen, simulateApi, type SimulatedApi } from '../api/executions.test-support';
import { ExecutionPlanSection, PLAN_DELAY_MS, useExecutionPlan, useFormExecutionPlan, type ExecutionPlanOptions } from '.';
import { BLOCKED, BLOCKED_MESSAGE, JOIN, REUSE, RUN_AND_DELIVER, RUN_ONLY, planOf, reuseWhen } from './plan.test-support';

const PLAN = `POST /v1/workflows/${WORKFLOW_ID}/execution-plan`;
const FEBRUARY = { periodo: { start: '2026-02-01', end: '2026-02-28' } };
const MARCH = { periodo: { start: '2026-03-01', end: '2026-03-31' } };

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Harness({ initial, version = 1, mode = 'batch' }: { initial: ExecutionPlanOptions['parameters']; version?: number; mode?: 'batch' | 'simulation' }) {
  const [parameters, setParameters] = useState(initial);
  const plan = useExecutionPlan(WORKFLOW_ID, { mode, parameters, version });
  return (
    <>
      <button onClick={() => setParameters(MARCH)}>Março</button>
      <button onClick={() => setParameters(FEBRUARY)}>Fevereiro</button>
      <button onClick={() => setParameters(null)}>Inválido</button>
      <ExecutionPlanSection plan={plan} />
    </>
  );
}

const origins = () => screen.getByRole('status', { name: 'Origens' });

describe('Plano das origens: cada ação, com o exemplo do contrato', () => {
  it.each([
    ['reuse', [REUSE], `Reaproveita o resultado de ${reuseWhen()}. 2 registros com erro na origem.`, 'v1'],
    ['join', [JOIN], 'Já está rodando. O resultado dela será usado.', 'v1'],
    ['run_and_deliver', [RUN_AND_DELIVER], 'Vai rodar e entregar o CSV dela.', 'v1'],
    ['run_only', [RUN_ONLY], 'Vai rodar sem entregar.', 'v2'],
  ])('%s: nome, versão e o texto da ação', async (_action, items, text, version) => {
    api.respond(PLAN, json(planOf(...items)));
    renderScreen(<Harness initial={FEBRUARY} />);

    const section = await waitFor(() => within(origins()).getByRole('list'), { timeout: 3000 });
    const row = within(section).getByRole('listitem');
    expect(within(origins()).getByRole('heading', { name: 'Origens' })).toBeInTheDocument();
    expect(within(row).getByText('Campanha de referência — origem')).toBeInTheDocument();
    expect(within(row).getByText(version)).toBeInTheDocument();
    expect(within(row).getByText(text)).toBeInTheDocument();
  });

  it('reuse sem falhas não fala de registros com erro; com uma só, usa o singular', async () => {
    api.respond(PLAN, json(planOf({ ...REUSE, records_failed: 0 })), json(planOf({ ...REUSE, records_failed: 1 })));
    renderScreen(<Harness initial={FEBRUARY} />);

    expect(await screen.findByText(`Reaproveita o resultado de ${reuseWhen()}.`, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByText(/com erro na origem/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Março' }));

    expect(
      await screen.findByText(`Reaproveita o resultado de ${reuseWhen()}. 1 registro com erro na origem.`, {}, { timeout: 3000 }),
    ).toBeInTheDocument();
  });

  it('blocked: mostra a mensagem da API, como erro', async () => {
    api.respond(PLAN, json(planOf(BLOCKED)));
    renderScreen(<Harness initial={FEBRUARY} />);

    const message = await screen.findByText(BLOCKED_MESSAGE, {}, { timeout: 3000 });
    expect(message).toHaveClass('fc-plan-blocked');
  });

  it('com a ordem do plano: uma linha por origem', async () => {
    api.respond(PLAN, json(planOf(RUN_ONLY, BLOCKED)));
    renderScreen(<Harness initial={FEBRUARY} />);

    const rows = await waitFor(() => within(origins()).getAllByRole('listitem'), { timeout: 3000 });
    expect(rows).toHaveLength(2);
  });
});

describe('Plano das origens: sem dependência e com falha', () => {
  it('sem item (workflow sem dependência), não mostra a seção', async () => {
    api.respond(PLAN, json(planOf()));
    renderScreen(<Harness initial={FEBRUARY} />);

    await waitFor(() => expect(api.callsTo(PLAN)).toHaveLength(1), { timeout: 3000 });
    expect(screen.queryByText('Origens')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('com falha, avisa que o disparo continua possível e **Tentar de novo** pede o plano outra vez', async () => {
    api.respond(PLAN, problem(500, 'internal_error'), json(planOf(RUN_ONLY)));
    const { user } = renderScreen(<Harness initial={FEBRUARY} />);

    expect(await screen.findByText('Não foi possível ver as origens. O disparo continua possível.', {}, { timeout: 3000 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('Vai rodar sem entregar.')).toBeInTheDocument();
    expect(screen.queryByText(/Não foi possível ver as origens/)).not.toBeInTheDocument();
    expect(api.callsTo(PLAN)).toHaveLength(2);
  });

  it('enquanto **Tentar de novo** espera a resposta, o aviso continua na página e o botão não perde o foco', async () => {
    let answer: (response: Response) => void = () => {};
    api.respond(
      PLAN,
      problem(500, 'internal_error'),
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    );
    const { user } = renderScreen(<Harness initial={FEBRUARY} />);
    const button = await screen.findByRole('button', { name: 'Tentar de novo' }, { timeout: 3000 });

    await user.click(button);
    await waitFor(() => expect(api.callsTo(PLAN)).toHaveLength(2));

    expect(screen.getByText(/Não foi possível ver as origens/)).toBeInTheDocument();
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-busy', 'true');

    act(() => answer(json(planOf(RUN_ONLY))));
    expect(await screen.findByText('Vai rodar sem entregar.')).toBeInTheDocument();
    expect(screen.queryByText(/Não foi possível ver as origens/)).not.toBeInTheDocument();
  });

  it('a seção é anunciada ao leitor de tela: a região de status já está na página e recebe o plano', async () => {
    api.respond(PLAN, json(planOf(RUN_ONLY)));
    renderScreen(<Harness initial={FEBRUARY} />);

    const region = origins();
    expect(region).toBeEmptyDOMElement();
    expect(await within(region).findByText('Vai rodar sem entregar.', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Origens' })).toBe(region);
  });
});

describe('Plano das origens: o atraso de 400 ms', () => {
  async function advance(ms: number) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  it('pede o plano 400 ms depois da última mudança, com o corpo do contrato', async () => {
    api.respond(PLAN, json(planOf(RUN_ONLY)));
    renderScreen(<Harness initial={FEBRUARY} version={3} />);

    await advance(PLAN_DELAY_MS - 1);
    expect(api.callsTo(PLAN)).toHaveLength(0);
    await advance(1);
    expect(api.callsTo(PLAN)).toHaveLength(1);
    expect(JSON.parse(await api.callsTo(PLAN)[0]!.text())).toEqual({ mode: 'batch', parameters: FEBRUARY, version: 3 });
  });

  it('a troca de período refaz o plano e ignora a resposta velha', async () => {
    let answerFebruary: (response: Response) => void = () => {};
    api.respond(
      PLAN,
      new Promise<Response>((resolve) => {
        answerFebruary = resolve;
      }),
      json(planOf({ ...RUN_AND_DELIVER, parameters: MARCH })),
    );
    renderScreen(<Harness initial={FEBRUARY} />);
    await advance(PLAN_DELAY_MS);
    expect(api.callsTo(PLAN)).toHaveLength(1);

    // The period changes while the first answer is still on the way: the section drops it and waits the pause again.
    act(() => screen.getByRole('button', { name: 'Março' }).click());
    await advance(PLAN_DELAY_MS - 1);
    expect(api.callsTo(PLAN)).toHaveLength(1);
    await advance(1);
    expect(api.callsTo(PLAN)).toHaveLength(2);
    expect(JSON.parse(await api.callsTo(PLAN)[1]!.text()).parameters).toEqual(MARCH);
    await advance(50);
    expect(screen.getByText('Vai rodar e entregar o CSV dela.')).toBeInTheDocument();

    // The old answer arrives late and shows nothing.
    await act(async () => {
      answerFebruary(json(planOf(REUSE)));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.queryByText(/Reaproveita/)).not.toBeInTheDocument();
    expect(screen.getByText('Vai rodar e entregar o CSV dela.')).toBeInTheDocument();
  });

  it('muda os parâmetros e a resposta de antes some até a nova chegar', async () => {
    api.respond(PLAN, json(planOf(RUN_ONLY)));
    renderScreen(<Harness initial={FEBRUARY} />);
    await advance(PLAN_DELAY_MS);
    await advance(200);
    expect(screen.getByText('Vai rodar sem entregar.')).toBeInTheDocument();

    act(() => screen.getByRole('button', { name: 'Março' }).click());

    expect(screen.queryByText('Vai rodar sem entregar.')).not.toBeInTheDocument();
  });

  it('com parâmetros inválidos, não pede o plano e a seção some', async () => {
    api.respond(PLAN, json(planOf(RUN_ONLY)));
    renderScreen(<Harness initial={null} />);

    await advance(PLAN_DELAY_MS * 3);
    expect(api.callsTo(PLAN)).toHaveLength(0);
    expect(screen.queryByText('Origens')).not.toBeInTheDocument();
  });

  it('várias mudanças seguidas pedem o plano uma vez só', async () => {
    api.respond(PLAN, json(planOf(RUN_ONLY)));
    renderScreen(<Harness initial={FEBRUARY} />);
    await advance(PLAN_DELAY_MS);

    act(() => screen.getByRole('button', { name: 'Março' }).click());
    await advance(PLAN_DELAY_MS - 100);
    act(() => screen.getByRole('button', { name: 'Fevereiro' }).click());
    await advance(PLAN_DELAY_MS - 100);
    act(() => screen.getByRole('button', { name: 'Março' }).click());
    await advance(PLAN_DELAY_MS);

    expect(api.callsTo(PLAN)).toHaveLength(2);
  });

  it('não habilitado (o que se roda ainda não foi lido, ou o rascunho tem problemas), não pede o plano', async () => {
    api.respond(PLAN, json(planOf(RUN_ONLY)));
    function Waiting() {
      const plan = useExecutionPlan(WORKFLOW_ID, { mode: 'simulation', parameters: FEBRUARY, enabled: false });
      return <ExecutionPlanSection plan={plan} />;
    }
    renderScreen(<Waiting />);

    await advance(PLAN_DELAY_MS * 3);
    expect(api.callsTo(PLAN)).toHaveLength(0);
  });

  it('no lote, sem version, não pede o plano', async () => {
    api.respond(PLAN, json(planOf(RUN_ONLY)));
    function NoVersion() {
      const plan = useExecutionPlan(WORKFLOW_ID, { mode: 'batch', parameters: FEBRUARY });
      return <ExecutionPlanSection plan={plan} />;
    }
    renderScreen(<NoVersion />);

    await advance(PLAN_DELAY_MS * 3);
    expect(api.callsTo(PLAN)).toHaveLength(0);
  });

  it('na simulação do rascunho, o corpo não leva version', async () => {
    api.respond(PLAN, json(planOf()));
    function Draft() {
      const plan = useExecutionPlan(WORKFLOW_ID, { mode: 'simulation', parameters: FEBRUARY });
      return <ExecutionPlanSection plan={plan} />;
    }
    renderScreen(<Draft />);

    await advance(PLAN_DELAY_MS);
    expect(JSON.parse(await api.callsTo(PLAN)[0]!.text())).toEqual({ mode: 'simulation', parameters: FEBRUARY });
  });
});

describe('Plano das origens: o bloco dos diálogos', () => {
  const PERIOD = [
    { name: 'periodo', type: 'period' as const, required: true, list: false, scale: null, default: null, allowed_values: null, description: null },
  ];

  function Dialog({ values }: { values: Parameters<typeof useFormExecutionPlan>[1]['values'] }) {
    const { plan, blocked } = useFormExecutionPlan(WORKFLOW_ID, { mode: 'simulation', declared: PERIOD, values });
    return (
      <>
        <ExecutionPlanSection plan={plan} />
        <p>{blocked ?? 'sem bloqueio'}</p>
      </>
    );
  }

  it('lê os valores do formulário e devolve o motivo do bloqueio', async () => {
    api.respond(PLAN, json(planOf(BLOCKED)));
    renderScreen(<Dialog values={{ periodo: { usingDefault: false, text: '', start: '2026-02-01', end: '2026-02-28', items: [], incomplete: [], relative: null } }} />);

    expect(await screen.findByText(BLOCKED_MESSAGE, { selector: 'p' }, { timeout: 3000 })).toBeInTheDocument();
  });
});
