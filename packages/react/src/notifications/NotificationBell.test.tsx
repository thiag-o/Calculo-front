import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSessionData } from '../session';
import { NotificationBell } from './NotificationBell';
import { useOpenNotificationBell } from './openBell';
import {
  LIST,
  READ,
  WORKFLOW,
  alert,
  noContent,
  oneOfEachKind,
  page,
  problem,
  renderScreen,
  versionAlerts,
  reprocessingAlerts,
  simulateApi,
  type SimulatedApi,
} from './notifications.test-support';

/** The module root has no portal container yet (the first render of `FluxoRoot`): the test switches it off. */
const portalOff = vi.hoisted(() => ({ value: false }));
vi.mock('../design-system', async (original) => {
  const actual = await original<typeof import('../design-system')>();
  return {
    ...actual,
    useFluxoPortal: () => {
      const container = actual.useFluxoPortal();
      return portalOff.value ? null : container;
    },
  };
});

// The first render of the file pays for the module root and Radix: with the machine busy (the whole suite, the e2e) it took over
// the 1 s default of `findBy*` (F179, F177: 3 occurrences). A longer wait on the first sight of the bell, no global change (F43, D12).
const SLOW = { timeout: 4000 };

let api: SimulatedApi;
const onOpenExecution = vi.fn();
const onOpenSchedules = vi.fn();
const onOpenVersion = vi.fn();

beforeEach(() => {
  api = simulateApi();
  onOpenExecution.mockReset();
  onOpenSchedules.mockReset();
  onOpenVersion.mockReset();
});

afterEach(() => {
  portalOff.value = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderBell(options: { advanceTimers?: (ms: number) => unknown; withVersions?: boolean } = {}) {
  const { withVersions = true, ...rest } = options;
  return renderScreen(
    <NotificationBell
      onOpenExecution={onOpenExecution}
      onOpenSchedules={onOpenSchedules}
      {...(withVersions ? { onOpenVersion } : {})}
    />,
    rest,
  );
}

function bell() {
  return screen.getByRole('button', { name: /^Alertas/ });
}

async function openBell(user: ReturnType<typeof renderBell>['user']) {
  await user.click(bell());
  return screen.findByRole('dialog', { name: 'Alertas' });
}

async function readBody(request: Request): Promise<unknown> {
  return JSON.parse(await request.text());
}

describe('NotificationBell: contagem', () => {
  it('mostra os não lidos num badge e no nome do botão', async () => {
    api.respond(LIST, page([alert(), alert(), alert(), alert({ read: true })]));
    renderBell();

    const button = await screen.findByRole('button', { name: 'Alertas, 3 não lidos' }, SLOW);
    expect(within(button).getByText('3')).toBeInTheDocument();
  });

  it('usa a contagem da API, que soma todas as páginas', async () => {
    api.respond(LIST, page([alert()], { unread: 42, nextCursor: 'c2' }));
    renderBell();

    const button = await screen.findByRole('button', { name: 'Alertas, 42 não lidos' }, SLOW);
    expect(within(button).getByText('42')).toBeInTheDocument();
  });

  it('acima de 99, o badge mostra 99+ e o nome o número exato', async () => {
    api.respond(LIST, page([alert()], { unread: 1250 }));
    renderBell();

    const button = await screen.findByRole('button', { name: 'Alertas, 1.250 não lidos' }, SLOW);
    expect(within(button).getByText('99+')).toBeInTheDocument();
  });

  it('no singular, com um não lido', async () => {
    api.respond(LIST, page([alert()]));
    renderBell();

    expect(await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW)).toBeInTheDocument();
  });

  it('sem não lidos, sem badge', async () => {
    api.respond(LIST, page([alert({ read: true })]));
    renderBell();

    const button = await screen.findByRole('button', { name: 'Alertas, nenhum não lido' }, SLOW);
    expect(button).toHaveTextContent('');
  });

  it('enquanto carrega, o botão se chama só Alertas', () => {
    api.respond(LIST, new Promise<Response>(() => {}));
    renderBell();

    expect(screen.getByRole('button', { name: 'Alertas' })).toBeInTheDocument();
  });
});

describe('NotificationBell: lista', () => {
  it('mostra cada tipo com ponto e título, o detalhe, quando e o link', async () => {
    api.respond(LIST, page(oneOfEachKind()));
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 4 não lidos' }, SLOW);

    const popover = await openBell(user);
    const items = within(popover).getAllByRole('listitem');
    expect(items).toHaveLength(6);

    const expected = [
      { title: 'Execução aguarda decisão', tone: 'amber', link: 'Abrir execução', when: 'há 5 min', unread: true },
      { title: 'Alerta na pré-validação', tone: 'amber', link: 'Abrir execução', when: 'há 10 min', unread: true },
      { title: 'Execução abortada', tone: 'red', link: 'Abrir execução', when: 'há 15 min', unread: true },
      { title: 'Execução com erros', tone: 'red', link: 'Abrir execução', when: 'há 20 min', unread: false },
      { title: 'Agendamento não disparou', tone: 'red', link: 'Abrir agendamentos', when: 'há 25 min', unread: true },
      { title: 'Agendamento não executou', tone: 'amber', link: 'Abrir agendamentos', when: 'há 30 min', unread: false },
    ];
    expected.forEach((row, index) => {
      const item = within(items[index]!);
      const title = item.getByText(row.title);
      expect(title.closest('.fc-status')).toHaveClass(`fc-status-${row.tone}`);
      expect(item.getByText(row.when)).toBeInTheDocument();
      expect(item.getByRole('button', { name: row.link })).toHaveAccessibleDescription(row.title);
      if (row.unread) expect(items[index]).toHaveTextContent('não lido');
      else expect(items[index]).not.toHaveTextContent('não lido');
    });
    expect(within(items[2]!).getByText('Pontuação de exemplo: a fonte ItensNF não respondeu.')).toBeInTheDocument();
  });

  it('com mais páginas, diz que mostra só os mais recentes', async () => {
    api.respond(LIST, page([alert(), alert({ read: true })], { nextCursor: 'c2', unread: 30 }));
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 30 não lidos' }, SLOW);

    const popover = await openBell(user);
    expect(within(popover).getByText('Mostrando os 2 alertas mais recentes.')).toBeInTheDocument();
  });

  it('vazio: Nenhum alerta, e Marcar todos desabilitado com o motivo', async () => {
    api.respond(LIST, page([]));
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, nenhum não lido' }, SLOW);

    const popover = await openBell(user);
    expect(within(popover).getByText('Nenhum alerta')).toBeInTheDocument();
    expect(within(popover).queryByRole('list')).not.toBeInTheDocument();
    const markAll = within(popover).getByRole('button', { name: 'Marcar todos como lidos' });
    expect(markAll).toHaveAttribute('aria-disabled', 'true');
    expect(markAll).toHaveAccessibleDescription('Todos os alertas já foram lidos');
  });

  it('carregando: o esqueleto anuncia Carregando alertas', async () => {
    api.respond(LIST, new Promise<Response>(() => {}));
    const { user } = renderBell();

    const popover = await openBell(user);
    expect(within(popover).getByRole('status')).toHaveTextContent('Carregando alertas');
    expect(within(popover).queryByRole('button', { name: 'Marcar todos como lidos' })).not.toBeInTheDocument();
  });

  it('erro: diz o que houve e Tentar de novo carrega a lista', async () => {
    api.respond(LIST, problem(403, 'no_permission'), page([alert()]));
    const { user } = renderBell();
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(1));

    const popover = await openBell(user);
    const error = await within(popover).findByRole('alert');
    expect(error).toHaveTextContent('Não foi possível carregar os alertas');
    expect(error).toHaveTextContent('Você não tem permissão para ver os alertas neste tenant. Peça acesso a um Admin.');
    expect(bell()).toHaveAccessibleName('Alertas');

    await user.click(within(popover).getByRole('button', { name: 'Tentar de novo' }));
    expect(await within(popover).findByText('Execução aguarda decisão')).toBeInTheDocument();
    expect(within(popover).queryByRole('alert')).not.toBeInTheDocument();
    expect(bell()).toHaveAccessibleName('Alertas, 1 não lido');
  });
});

describe('NotificationBell: abrir um alerta', () => {
  it('marca como lido, fecha o popover e abre a execução', async () => {
    const decision = alert();
    api.respond(LIST, page([decision, alert()]), page([{ ...decision, read: true }, alert()]));
    api.respond(READ, noContent());
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 2 não lidos' }, SLOW);

    const popover = await openBell(user);
    const [first] = within(popover).getAllByRole('listitem');
    await user.click(within(first!).getByRole('button', { name: 'Abrir execução' }));

    expect(onOpenExecution).toHaveBeenCalledWith(decision.execution!.id);
    expect(onOpenSchedules).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(bell()).toHaveAccessibleName('Alertas, 1 não lido'));
    await waitFor(() => expect(api.callsTo(READ)).toHaveLength(1));
    expect(await readBody(api.callsTo(READ)[0]!)).toEqual({ ids: [decision.id] });
    // The list is fetched again after the answer.
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(2));
  });

  it('alerta de agendamento sem execução abre a aba Agendamentos do workflow', async () => {
    const skipped = oneOfEachKind()[5]!;
    const failed = oneOfEachKind()[4]!;
    api.respond(LIST, page([failed, skipped]));
    api.respond(READ, noContent());
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);

    const popover = await openBell(user);
    await user.click(within(within(popover).getAllByRole('listitem')[0]!).getByRole('button', { name: 'Abrir agendamentos' }));

    expect(onOpenSchedules).toHaveBeenCalledWith(WORKFLOW.id);
    expect(onOpenExecution).not.toHaveBeenCalled();
    await waitFor(() => expect(api.callsTo(READ)).toHaveLength(1));
    expect(await readBody(api.callsTo(READ)[0]!)).toEqual({ ids: [failed.id] });
  });

  it('um alerta já lido só navega, sem marcar de novo', async () => {
    const read = alert({ read: true });
    api.respond(LIST, page([read]));
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, nenhum não lido' }, SLOW);

    const popover = await openBell(user);
    await user.click(within(popover).getByRole('button', { name: 'Abrir execução' }));

    expect(onOpenExecution).toHaveBeenCalledWith(read.execution!.id);
    expect(api.callsTo(READ)).toHaveLength(0);
  });

  it('se a marcação falha, a lista lida de novo traz o alerta como não lido', async () => {
    const decision = alert();
    api.respond(LIST, page([decision]));
    let fail: (response: Response) => void = () => {};
    api.respond(READ, () => new Promise<Response>((resolve) => (fail = resolve)));
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);

    const popover = await openBell(user);
    await user.click(within(popover).getByRole('button', { name: 'Abrir execução' }));

    // Marked at once, while the answer is on its way.
    await waitFor(() => expect(bell()).toHaveAccessibleName('Alertas, nenhum não lido'));
    await waitFor(() => expect(api.callsTo(READ)).toHaveLength(1));
    fail(problem(500, 'internal_error'));
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(2));
    await waitFor(() => expect(bell()).toHaveAccessibleName('Alertas, 1 não lido'));
  });
});

describe('NotificationBell: Marcar todos como lidos', () => {
  it('envia all: true e zera a contagem', async () => {
    const items = oneOfEachKind();
    api.respond(
      LIST,
      page(items, { unread: 25 }),
      page(
        items.map((item) => ({ ...item, read: true })),
        { unread: 0 },
      ),
    );
    api.respond(READ, noContent());
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 25 não lidos' }, SLOW);

    const popover = await openBell(user);
    await user.click(within(popover).getByRole('button', { name: 'Marcar todos como lidos' }));

    await waitFor(() => expect(bell()).toHaveAccessibleName('Alertas, nenhum não lido'));
    expect(await readBody(api.callsTo(READ)[0]!)).toEqual({ all: true });
    expect(within(popover).queryByText(/não lido/)).not.toBeInTheDocument();
    expect(within(popover).getByRole('button', { name: 'Marcar todos como lidos' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('zera a contagem mesmo com não lidos além da página, sem depender da nova busca', async () => {
    const items = oneOfEachKind();
    // 35 unread in the tenant, only the first page loaded; the refetch after the marking fails.
    api.respond(LIST, page(items, { unread: 35, nextCursor: 'cursor-2' }), problem(500, 'internal_error'));
    api.respond(READ, noContent());
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 35 não lidos' }, SLOW);

    const popover = await openBell(user);
    await user.click(within(popover).getByRole('button', { name: 'Marcar todos como lidos' }));

    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(2));
    await waitFor(() => expect(bell()).toHaveAccessibleName('Alertas, nenhum não lido'));
    expect(within(bell()).queryByText(/\d/)).not.toBeInTheDocument();
    expect(within(popover).queryByText(/não lido/)).not.toBeInTheDocument();
  });

  it('em erro, mostra a mensagem e mantém os não lidos', async () => {
    api.respond(LIST, page([alert(), alert()]));
    api.respond(READ, problem(403, 'no_permission'));
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 2 não lidos' }, SLOW);

    const popover = await openBell(user);
    await user.click(within(popover).getByRole('button', { name: 'Marcar todos como lidos' }));

    const error = await within(popover).findByRole('alert');
    expect(error).toHaveTextContent('Não foi possível marcar os alertas como lidos');
    expect(error).toHaveTextContent('Texto do servidor para no_permission.');
    expect(bell()).toHaveAccessibleName('Alertas, 2 não lidos');
  });
});

describe('NotificationBell: atualização', () => {
  it('busca a lista de novo a cada 30 s e atualiza a contagem', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    api.respond(LIST, page([alert()]), page([alert(), alert(), alert()]));
    renderBell();
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(29_900);
    });
    expect(api.callsTo(LIST)).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(2));
    expect(await screen.findByRole('button', { name: 'Alertas, 3 não lidos' }, SLOW)).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(3));
  });

  it('falha no meio da atualização: para, mantém a lista e oferece Tentar de novo', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    api.respond(LIST, page([alert()]), problem(500, 'internal_error'), page([alert(), alert()]));
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(2));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000);
    });
    expect(api.callsTo(LIST)).toHaveLength(2);
    expect(bell()).toHaveAccessibleName('Alertas, 1 não lido');

    const popover = await openBell(user);
    const error = within(popover).getByRole('alert');
    expect(error).toHaveTextContent('Não foi possível atualizar os alertas');
    expect(within(popover).getByText('Execução aguarda decisão')).toBeInTheDocument();

    await user.click(within(popover).getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(bell()).toHaveAccessibleName('Alertas, 2 não lidos'));
    expect(within(popover).queryByRole('alert')).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(4));
  });
});

describe('NotificationBell: teclado', () => {
  it('abre com Enter, fecha com Esc e devolve o foco ao botão', async () => {
    api.respond(LIST, page([alert()]));
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);

    await user.tab();
    expect(bell()).toHaveFocus();
    expect(bell()).toHaveAttribute('aria-expanded', 'false');

    await user.keyboard('{Enter}');
    const popover = await screen.findByRole('dialog', { name: 'Alertas' });
    expect(bell()).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(popover).toContainElement(document.activeElement as HTMLElement));

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(bell()).toHaveFocus();
  });

  it('o link do alerta se alcança pelo Tab e abre com Enter', async () => {
    const decision = alert();
    api.respond(LIST, page([decision]));
    api.respond(READ, noContent());
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);

    await user.tab();
    await user.keyboard('{Enter}');
    const popover = await screen.findByRole('dialog', { name: 'Alertas' });
    const link = within(popover).getByRole('button', { name: 'Abrir execução' });
    for (let step = 0; step < 4 && document.activeElement !== link; step += 1) await user.tab();
    expect(link).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(onOpenExecution).toHaveBeenCalledWith(decision.execution!.id);
  });
});

describe('NotificationBell: sondagem e marcação como lido', () => {
  it('a sondagem de 30 s espera enquanto um "marcar como lido" está pendente e volta depois', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const decision = alert();
    api.respond(LIST, page([decision]), page([{ ...decision, read: true }]));
    let answer: (response: Response) => void = () => {};
    api.respond(READ, () => new Promise<Response>((resolve) => (answer = resolve)));
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);

    const popover = await openBell(user);
    await user.click(within(popover).getByRole('button', { name: 'Abrir execução' }));
    await waitFor(() => expect(api.callsTo(READ)).toHaveLength(1));

    // The marking is on its way: 90 s later no refresh was asked, so none can undo the alert read on screen.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000);
    });
    expect(api.callsTo(LIST)).toHaveLength(1);
    expect(bell()).toHaveAccessibleName('Alertas, nenhum não lido');

    await act(async () => answer(noContent()));
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(2));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(3));
  });

  it('uma atualização em voo quando o alerta é aberto não traz o alerta de volta como não lido', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const decision = alert();
    let releasePoll: (response: Response) => void = () => {};
    api.respond(
      LIST,
      page([decision]),
      () => new Promise<Response>((resolve) => (releasePoll = resolve)),
      page([{ ...decision, read: true }]),
    );
    api.respond(READ, noContent());
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(2));
    const popover = await openBell(user);
    await user.click(within(popover).getByRole('button', { name: 'Abrir execução' }));
    await waitFor(() => expect(api.callsTo(READ)).toHaveLength(1));

    // The answer read before the marking arrives late, with the alert still unread: it is not written.
    await act(async () => releasePoll(page([decision])));
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(3));
    expect(bell()).toHaveAccessibleName('Alertas, nenhum não lido');
  });

  it('com a lista em erro, marcar como lido não retoma a sondagem: só "Tentar de novo" retoma (ADR 0067)', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    api.respond(LIST, page([alert()]), problem(500, 'internal_error'), page([alert()]));
    api.respond(READ, noContent());
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(2));

    const popover = await openBell(user);
    await user.click(within(popover).getByRole('button', { name: 'Abrir execução' }));
    await waitFor(() => expect(api.callsTo(READ)).toHaveLength(1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    // The marking settled and the 30 s refresh did not come back: the list is still the one of the failed refresh.
    expect(api.callsTo(LIST)).toHaveLength(2);

    await user.click(bell());
    await user.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(3));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(4));
  });

  it('se a sessão mudou durante a marcação, o fim dela não lê a lista de novo', async () => {
    api.respond(LIST, page([alert()]));
    let answer: (response: Response) => void = () => {};
    api.respond(READ, () => new Promise<Response>((resolve) => (answer = resolve)));
    const { user, queryClient } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);
    const popover = await openBell(user);
    await user.click(within(popover).getByRole('button', { name: 'Abrir execução' }));
    await waitFor(() => expect(api.callsTo(READ)).toHaveLength(1));
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    act(() => clearSessionData(queryClient));
    await act(async () => answer(noContent()));

    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe('NotificationBell: foco e portal', () => {
  it('depois de abrir um alerta, o foco volta ao sino (o foco na tela de destino fica para o épico 14), nunca ao body', async () => {
    api.respond(LIST, page([alert()]));
    api.respond(READ, noContent());
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);

    const popover = await openBell(user);
    await user.click(within(popover).getByRole('button', { name: 'Abrir execução' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(bell()).toHaveFocus();
    expect(document.body).not.toHaveFocus();
  });

  it('fechar sem abrir um alerta continua devolvendo o foco ao sino', async () => {
    api.respond(LIST, page([alert()]));
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);

    await openBell(user);
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(bell()).toHaveFocus();
  });

  it('sem o contêiner do portal do módulo, o popover não abre vazio com aria-expanded verdadeiro', async () => {
    portalOff.value = true;
    api.respond(LIST, page([alert()]));
    const { user } = renderBell();

    await user.click(await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW));

    expect(bell()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('NotificationBell: alertas de versão e de entrega (E10-33, D147)', () => {
  it('mostra o texto da API, o ícone de versão e o de execução, e o link de cada um', async () => {
    api.respond(LIST, page(versionAlerts()));
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 3 não lidos' }, SLOW);

    const popover = await openBell(user);
    const items = within(popover).getAllByRole('listitem');
    expect(items).toHaveLength(3);

    const expected = [
      {
        title: 'Versão para revisão',
        detail: 'Versão 2 de Pontuação de exemplo enviada para revisão por Carla Dias.',
        icon: 'version',
        link: 'Abrir versão',
      },
      {
        title: 'Versão devolvida',
        detail: 'A versão 2 de Pontuação de exemplo foi devolvida: a regra 4 ficou sem teste.',
        icon: 'version',
        link: 'Abrir versão',
      },
      {
        title: 'Arquivo da execução atrasado',
        detail:
          'O estado de Pontuação de exemplo foi aplicado, mas o arquivo ainda não foi gerado. O Fluxo tenta de novo a cada 10 minutos.',
        icon: 'execution',
        link: 'Abrir execução',
      },
    ];
    expected.forEach((row, index) => {
      const item = within(items[index]!);
      expect(item.getByText(row.title).closest('.fc-status')).toHaveClass('fc-status-amber');
      expect(item.getByText(row.detail)).toBeInTheDocument();
      expect(items[index]!.querySelector(`[data-kind-icon="${row.icon}"] svg`)).not.toBeNull();
      expect(item.getByRole('button', { name: row.link })).toHaveAccessibleDescription(row.title);
    });
  });

  it('o alerta de versão abre a tela da versão e marca como lido', async () => {
    const [submitted] = versionAlerts();
    api.respond(LIST, page([submitted!]));
    api.respond(READ, noContent());
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);

    const popover = await openBell(user);
    await user.click(within(popover).getByRole('button', { name: 'Abrir versão' }));

    expect(onOpenVersion).toHaveBeenCalledWith(WORKFLOW.id, 2);
    expect(onOpenExecution).not.toHaveBeenCalled();
    expect(onOpenSchedules).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(api.callsTo(READ)).toHaveLength(1));
    expect(await readBody(api.callsTo(READ)[0]!)).toEqual({ ids: [submitted!.id] });
  });

  it('a entrega atrasada abre o painel da execução, não a versão', async () => {
    const stalled = versionAlerts()[2]!;
    api.respond(LIST, page([stalled]));
    api.respond(READ, noContent());
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);

    const popover = await openBell(user);
    await user.click(within(popover).getByRole('button', { name: 'Abrir execução' }));

    expect(onOpenExecution).toHaveBeenCalledWith(stalled.execution!.id);
    expect(onOpenVersion).not.toHaveBeenCalled();
  });

  it('sem quem abra a versão, o alerta de versão aparece sem o link', async () => {
    api.respond(LIST, page([versionAlerts()[0]!]));
    const { user } = renderBell({ withVersions: false });
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);

    const popover = await openBell(user);
    expect(within(popover).getByText('Versão para revisão')).toBeInTheDocument();
    expect(within(popover).queryByRole('button', { name: 'Abrir versão' })).not.toBeInTheDocument();
  });
});

describe('NotificationBell: alertas do reprocessamento (E11-25)', () => {
  it('mostra o texto da API dos dois tipos novos, com o ícone de execução e o link para o painel', async () => {
    api.respond(LIST, page(reprocessingAlerts()));
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 2 não lidos' }, SLOW);

    const popover = await openBell(user);
    const items = within(popover).getAllByRole('listitem');
    expect(items).toHaveLength(2);

    const expected = [
      {
        title: 'Reprocessamento aguardando confirmação',
        detail: 'O reprocessamento de Pontuação de exemplo está pronto: 48 mudam, 552 iguais. Confirme até 18/12 às 06:02.',
        tone: 'fc-status-amber',
      },
      {
        title: 'Reprocessamento expirado',
        detail: 'O reprocessamento de Pontuação de exemplo expirou sem confirmação. Nada foi entregue.',
        tone: 'fc-status-gray',
      },
    ];
    expected.forEach((row, index) => {
      const item = within(items[index]!);
      expect(item.getByText(row.title).closest('.fc-status')).toHaveClass(row.tone);
      expect(item.getByText(row.detail)).toBeInTheDocument();
      expect(items[index]!.querySelector('[data-kind-icon="execution"] svg')).not.toBeNull();
      expect(item.getByRole('button', { name: 'Abrir execução' })).toHaveAccessibleDescription(row.title);
    });
  });

  it.each([
    ['aguardando confirmação', 0],
    ['expirado', 1],
  ])('o reprocessamento %s abre o painel da execução e marca como lido', async (_kind, index) => {
    const notification = reprocessingAlerts()[index]!;
    api.respond(LIST, page([notification]));
    api.respond(READ, noContent());
    const { user } = renderBell();
    await screen.findByRole('button', { name: 'Alertas, 1 não lido' }, SLOW);

    const popover = await openBell(user);
    await user.click(within(popover).getByRole('button', { name: 'Abrir execução' }));

    expect(onOpenExecution).toHaveBeenCalledWith(notification.execution!.id);
    expect(onOpenVersion).not.toHaveBeenCalled();
    expect(onOpenSchedules).not.toHaveBeenCalled();
    await waitFor(() => expect(api.callsTo(READ)).toHaveLength(1));
    expect(await readBody(api.callsTo(READ)[0]!)).toEqual({ ids: [notification.id] });
  });
});

describe('NotificationBell: aberto por outra tela do módulo (Ver todos, E11-25)', () => {
  function OpenAll() {
    const open = useOpenNotificationBell();
    return (
      <button type="button" onClick={open}>
        Ver todos
      </button>
    );
  }

  it('o pedido do mesmo módulo abre o popover, e o Esc devolve o foco ao sino', async () => {
    api.respond(LIST, page(oneOfEachKind()));
    const { user } = renderScreen(
      <>
        <OpenAll />
        <NotificationBell onOpenExecution={onOpenExecution} onOpenSchedules={onOpenSchedules} />
      </>,
    );
    await screen.findByRole('button', { name: /^Alertas, \d+ não lidos$/ }, SLOW);

    await user.click(screen.getByRole('button', { name: 'Ver todos' }));
    const popover = await screen.findByRole('dialog', { name: 'Alertas' });
    expect(within(popover).getAllByRole('listitem')).toHaveLength(6);

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(bell()).toHaveFocus();
  });
});
