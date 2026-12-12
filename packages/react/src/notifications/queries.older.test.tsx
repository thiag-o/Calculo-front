// The search for older pending alerts (F229, E11-25): what the marking does to what it found, and the answers that arrive late.
import '@testing-library/jest-dom/vitest';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, Fragment, StrictMode, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient, type Schemas } from '../api';
import { FluxoRoot } from '../design-system';
import { replaceSessionInCache } from '../session';
import { alert, API, LIST, noContent, page, problem, READ, simulateApi } from './notifications.test-support';
import {
  NEEDS_ACTION_OLDER_KEY,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useOlderNeedsAction,
  type NotificationList,
} from './queries';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const HEAD: NotificationList = { items: [], next_cursor: 'c0', unread_count: 0 };

/** Lists what the search found (by title), the cursor it goes on from, and the controls: search, mark one, mark all. */
function Probe({ head = HEAD, markId }: { head?: NotificationList; markId?: string }) {
  const older = useOlderNeedsAction(head);
  const markOne = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  return (
    <div>
      <ul aria-label="Achados">
        {older.items.map((item) => (
          <li key={item.id}>{item.title}</li>
        ))}
      </ul>
      <output aria-label="Cursor">{older.nextCursor ?? 'fim'}</output>
      <output aria-label="Achou">{older.outcome === null ? '' : older.outcome.found}</output>
      <output aria-label="Falha">{older.error === null ? '' : 'falhou'}</output>
      <output aria-label="Estado">{older.isSearching ? 'buscando' : 'parada'}</output>
      <button type="button" onClick={older.search}>
        Buscar
      </button>
      <button type="button" onClick={() => markOne.mutate(markId!)}>
        Marcar um
      </button>
      <button type="button" onClick={() => markAll.mutate()}>
        Marcar todos
      </button>
    </div>
  );
}

/** `Root` is `StrictMode` to mount twice: React only does it when the whole tree is inside it, not just a part. */
function mount(element = <Probe />, queryClient = createQueryClient(), Root: typeof Fragment | typeof StrictMode = Fragment) {
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  const user = userEvent.setup({ delay: null });
  const inModule = (content: ReactElement) => (
    <Root>
      <FluxoRoot theme="light">
        <ApiProvider apiUrl={API}>
          <QueryClientProvider client={queryClient}>{content}</QueryClientProvider>
        </ApiProvider>
      </FluxoRoot>
    </Root>
  );
  const view = render(inModule(element));
  return { user, queryClient, show: (content: ReactElement) => view.rerender(inModule(content)) };
}

const found = () => within(screen.getByRole('list', { name: 'Achados' }));
const titles = () => found().queryAllByRole('listitem').map((item) => item.textContent);
const cursor = () => screen.getByLabelText('Cursor').textContent;
const foundCount = () => screen.getByLabelText('Achou').textContent;
const failure = () => screen.getByLabelText('Falha').textContent;
const searchState = () => screen.getByLabelText('Estado').textContent;

function held() {
  let release: (response: Response) => void = () => undefined;
  const promise = new Promise<Response>((resolve) => {
    release = resolve;
  });
  return { promise, release: (response: Response) => release(response) };
}

const PRE = () => alert({ kind: 'pre_validation_alert', title: 'Pré-validação' });
const DECISION = () => alert({ kind: 'awaiting_decision', title: 'Decisão' });

describe('marcar como lido o que a busca achou', () => {
  it('um alerta de pré-validação lido sai do achado; os outros tipos seguem pendentes', async () => {
    const pre = PRE();
    const api = simulateApi();
    api.respond(LIST, page([pre, DECISION()]));
    api.respond(READ, noContent());
    const { user } = mount(<Probe markId={pre.id} />);
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(titles()).toEqual(['Pré-validação', 'Decisão']));

    await user.click(screen.getByRole('button', { name: 'Marcar um' }));

    await waitFor(() => expect(titles()).toEqual(['Decisão']));
  });

  it('marcar outro alerta (que não é de pré-validação) não tira nada do achado', async () => {
    const decision = DECISION();
    const api = simulateApi();
    api.respond(LIST, page([PRE(), decision]));
    api.respond(READ, noContent());
    const { user } = mount(<Probe markId={decision.id} />);
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(titles()).toHaveLength(2));

    await user.click(screen.getByRole('button', { name: 'Marcar um' }));
    await waitFor(() => expect(api.callsTo(READ)).toHaveLength(1));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Marcar um' })).toBeEnabled());
    expect(titles()).toEqual(['Pré-validação', 'Decisão']);
  });

  it('se a marcação falha, nada sai do achado', async () => {
    const pre = PRE();
    const api = simulateApi();
    api.respond(LIST, page([pre, DECISION()]));
    api.respond(READ, problem(500, 'internal_error'));
    const { user } = mount(<Probe markId={pre.id} />);
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(titles()).toHaveLength(2));

    await user.click(screen.getByRole('button', { name: 'Marcar um' }));
    await waitFor(() => expect(api.callsTo(READ)).toHaveLength(1));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Marcar um' })).toBeEnabled());
    expect(titles()).toEqual(['Pré-validação', 'Decisão']);
  });

  it('marcar todos tira todos os de pré-validação do achado e deixa os outros tipos', async () => {
    const api = simulateApi();
    api.respond(LIST, page([PRE(), DECISION(), PRE()]));
    api.respond(READ, noContent());
    const { user } = mount();
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(titles()).toHaveLength(3));

    await user.click(screen.getByRole('button', { name: 'Marcar todos' }));

    await waitFor(() => expect(titles()).toEqual(['Decisão']));
  });

  it('se marcar todos falha, nada sai do achado', async () => {
    const api = simulateApi();
    api.respond(LIST, page([PRE(), DECISION()]));
    api.respond(READ, problem(500, 'internal_error'));
    const { user } = mount();
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(titles()).toHaveLength(2));

    await user.click(screen.getByRole('button', { name: 'Marcar todos' }));
    await waitFor(() => expect(api.callsTo(READ)).toHaveLength(1));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Marcar todos' })).toBeEnabled());
    expect(titles()).toEqual(['Pré-validação', 'Decisão']);
  });
});

describe('marcar como lido enquanto a busca roda', () => {
  /** Starts a search whose only page is held, so the marking ends before it. */
  async function searching(markId?: string) {
    const answer = held();
    const api = simulateApi();
    api.respond(LIST, () => answer.promise);
    const { user, queryClient } = mount(<Probe markId={markId} />);
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(1));
    /** Clicks the marking button and waits for its answer: only the search is still running. */
    async function mark(button: string) {
      await user.click(screen.getByRole('button', { name: button }));
      await waitFor(() => expect(api.callsTo(READ)).toHaveLength(1));
      await waitFor(() => expect(queryClient.isMutating()).toBe(1));
    }
    return { answer, api, mark };
  }

  it('o alerta de pré-validação lido não volta com a resposta da busca, nem entra na conta do que ela achou', async () => {
    const pre = PRE();
    const { answer, api, mark } = await searching(pre.id);
    api.respond(READ, noContent());

    await mark('Marcar um');
    answer.release(page([pre, DECISION(), alert({ kind: 'pre_validation_alert', title: 'Outra pré-validação' })]));

    await waitFor(() => expect(cursor()).toBe('fim'));
    expect(titles()).toEqual(['Decisão', 'Outra pré-validação']);
    await waitFor(() => expect(foundCount()).toBe('2'));
  });

  it('marcar todos: nenhum de pré-validação volta com a resposta, e os outros tipos entram', async () => {
    const { answer, api, mark } = await searching();
    api.respond(READ, noContent());

    await mark('Marcar todos');
    answer.release(page([PRE(), DECISION(), PRE()]));

    await waitFor(() => expect(cursor()).toBe('fim'));
    expect(titles()).toEqual(['Decisão']);
  });

  it('um alerta de outro tipo, lido durante a busca, continua pendente e entra na lista', async () => {
    const decision = DECISION();
    const { answer, api, mark } = await searching(decision.id);
    api.respond(READ, noContent());

    await mark('Marcar um');
    answer.release(page([PRE(), decision]));

    await waitFor(() => expect(titles()).toEqual(['Pré-validação', 'Decisão']));
  });

  it.each(['Marcar um', 'Marcar todos'])('%s que falha durante a busca não tira nada da resposta', async (button) => {
    const pre = PRE();
    const { answer, api, mark } = await searching(pre.id);
    api.respond(READ, problem(500, 'internal_error'));

    await mark(button);
    answer.release(page([pre, DECISION()]));

    await waitFor(() => expect(titles()).toEqual(['Pré-validação', 'Decisão']));
  });
});

describe('sair da tela durante a busca', () => {
  /** An answer that never comes: it only rejects, as the browser does, when the request is aborted. */
  function untilAborted(request: Request): Promise<Response> {
    return new Promise((_resolve, reject) => {
      request.signal.addEventListener('abort', () => reject(request.signal.reason as Error), { once: true });
    });
  }

  it('aborta a chamada em andamento', async () => {
    const signals: AbortSignal[] = [];
    const api = simulateApi();
    api.respond(LIST, (request) => {
      signals.push(request.signal);
      return untilAborted(request);
    });
    const { user, queryClient } = mount();
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(signals).toHaveLength(1));
    expect(signals[0]!.aborted).toBe(false);

    cleanup();

    expect(signals[0]!.aborted).toBe(true);
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  });

  it('não começa a página seguinte, nem quando a resposta da atual chega assim mesmo', async () => {
    const answer = held();
    const api = simulateApi();
    api.respond(LIST, () => answer.promise);
    const { user, queryClient } = mount();
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(1));

    cleanup();
    answer.release(page([], { nextCursor: 'c1' }));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    expect(api.callsTo(LIST)).toHaveLength(1);
  });

  it('em StrictMode: sair cancela, e a visita seguinte começa sem erro e busca normalmente', async () => {
    let answered = false;
    const signals: AbortSignal[] = [];
    const api = simulateApi();
    api.respond(LIST, (request) => {
      signals.push(request.signal);
      return answered ? page([DECISION()]) : untilAborted(request);
    });
    const { user, queryClient } = mount(<Probe />, createQueryClient(), StrictMode);
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(signals).toHaveLength(1));
    expect(signals[0]!.aborted).toBe(false);
    cleanup();
    expect(signals[0]!.aborted).toBe(true);
    answered = true;

    const again = mount(<Probe />, queryClient, StrictMode);
    expect(failure()).toBe('');
    expect(searchState()).toBe('parada');
    await again.user.click(screen.getByRole('button', { name: 'Buscar' }));

    await waitFor(() => expect(titles()).toEqual(['Decisão']));
    expect(failure()).toBe('');
  });

  it('escondida e mostrada de novo com o mesmo estado (Activity): o cancelamento não vira erro e dá para buscar de novo', async () => {
    let answered = false;
    const api = simulateApi();
    api.respond(LIST, (request) => (answered ? page([DECISION()]) : untilAborted(request)));
    const inActivity = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Probe />
      </Activity>
    );
    const { user, queryClient, show } = mount(inActivity('visible'));
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(1));

    show(inActivity('hidden'));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    answered = true;
    show(inActivity('visible'));

    await waitFor(() => expect(searchState()).toBe('parada'));
    expect(failure()).toBe('');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(titles()).toEqual(['Decisão']));
  });
});

describe('uma busca por vez', () => {
  it.each([
    ['sucesso', () => page([], { nextCursor: 'c0' })],
    ['falha', () => problem(500, 'internal_error')],
  ])('depois do fim com %s, dá para buscar de novo', async (_end, first) => {
    const api = simulateApi();
    let answer = first;
    api.respond(LIST, () => answer());
    const { user, queryClient } = mount();
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    await waitFor(() => expect(searchState()).toBe('parada'));
    answer = () => page([DECISION()]);

    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    await waitFor(() => expect(titles()).toEqual(['Decisão']));
  });

  /** The old search goes on after being cancelled: its call does not react to the abort, so it is still pending in the new visit. */
  async function leftPending(Root: typeof Fragment | typeof StrictMode, element: ReactElement) {
    const stale = held();
    const api = simulateApi();
    let reads = 0;
    api.respond(LIST, () => {
      reads += 1;
      return reads === 1 ? stale.promise : page([DECISION()]);
    });
    const visit = mount(element, createQueryClient(), Root);
    await visit.user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(reads).toBe(1));
    return { ...visit, stale };
  }

  /** The new visit searches with the old search still pending, whose end does not let a second search of this visit through. */
  async function searchesAlone(user: ReturnType<typeof userEvent.setup>, queryClient: QueryClient) {
    expect(queryClient.isMutating()).toBe(1);
    await waitFor(() => expect(searchState()).toBe('parada'));
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(titles()).toEqual(['Decisão']));
    await waitFor(() => expect(searchState()).toBe('parada'));
  }

  it.each([
    ['sem StrictMode', Fragment],
    ['em StrictMode', StrictMode],
  ])('a busca da visita anterior, ainda pendente, não impede a da visita nova (%s)', async (_name, Root) => {
    const { queryClient, stale } = await leftPending(Root, <Probe />);
    cleanup();

    const again = mount(<Probe />, queryClient, Root);
    await searchesAlone(again.user, queryClient);

    stale.release(page([]));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(titles()).toEqual(['Decisão']);
  });

  it('a tela some e volta (Activity) com a busca anterior ainda pendente: não fica ocupada e busca de novo', async () => {
    const inActivity = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Probe />
      </Activity>
    );
    const { user, queryClient, stale, show } = await leftPending(Fragment, inActivity('visible'));
    show(inActivity('hidden'));
    show(inActivity('visible'));

    await searchesAlone(user, queryClient);

    stale.release(page([]));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(titles()).toEqual(['Decisão']);
    expect(failure()).toBe('');
  });

  it('o fim da busca da visita anterior não libera uma segunda busca enquanto a da visita nova roda', async () => {
    const answers: ((response: Response) => void)[] = [];
    const api = simulateApi();
    api.respond(LIST, () => new Promise<Response>((resolve) => answers.push(resolve)));
    const inActivity = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Probe />
      </Activity>
    );
    const { user, queryClient, show } = mount(inActivity('visible'));
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(answers).toHaveLength(1));
    show(inActivity('hidden'));
    show(inActivity('visible'));
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(answers).toHaveLength(2));

    answers[0]!(page([]));
    await waitFor(() => expect(queryClient.isMutating()).toBe(1));
    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(queryClient.isMutating()).toBe(1);
    answers[1]!(page([DECISION()]));
    await waitFor(() => expect(titles()).toEqual(['Decisão']));
    expect(answers).toHaveLength(2);
  });
});

describe('as respostas da busca que chegam tarde', () => {
  it('a que chega depois da troca de tenant não entra no cache do tenant novo', async () => {
    const answer = held();
    const api = simulateApi();
    api.respond(LIST, () => answer.promise);
    const queryClient = createQueryClient();
    const writes = vi.spyOn(queryClient, 'setQueryData');
    const { user } = mount(<Probe />, queryClient);
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(1));

    const other = { id: '20000000-0000-0000-0000-000000000002', name: 'Outra Distribuidora' };
    const next: Schemas['Session'] = {
      user: { id: '5f0c2a8e-4b1d-4c3e-9a77-1d2e3f4a5b6c', name: 'Ana Souza', email: 'ana@exemplo.com' },
      tenants: [other],
      current_tenant: other,
      permissions: ['executions.view'],
    };
    await act(() => replaceSessionInCache(queryClient, next));
    answer.release(page([DECISION()]));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    expect(writes.mock.calls.filter(([key]) => JSON.stringify(key) === JSON.stringify(NEEDS_ACTION_OLDER_KEY))).toHaveLength(0);
    expect(titles()).toEqual([]);
  });

  it('a que chega depois de sair da tela não é guardada', async () => {
    const answer = held();
    const api = simulateApi();
    api.respond(LIST, () => answer.promise);
    const queryClient = createQueryClient();
    const writes = vi.spyOn(queryClient, 'setQueryData');
    const { user } = mount(<Probe />, queryClient);
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(api.callsTo(LIST)).toHaveLength(1));

    cleanup();
    answer.release(page([DECISION()]));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    expect(writes.mock.calls.filter(([key]) => JSON.stringify(key) === JSON.stringify(NEEDS_ACTION_OLDER_KEY))).toHaveLength(0);
  });

  it('a que chega de uma visita anterior não entra na visita nova nem recua o cursor', async () => {
    const stale = held();
    const api = simulateApi();
    const first = DECISION();
    const second = alert({ kind: 'execution_aborted', title: 'Abortada' });
    let reads = 0;
    // A search reads 5 pages: the 1st call is the old visit's (held), the 2nd to the 6th are the new visit's search.
    api.respond(LIST, () => {
      reads += 1;
      if (reads === 1) return stale.promise;
      return page(reads === 6 ? [second] : [], { nextCursor: `c${reads}` });
    });
    const queryClient = createQueryClient();
    const { user } = mount(<Probe />, queryClient);
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(reads).toBe(1));
    cleanup();

    // The person comes back (the same cache) and searches again before the old answer arrives.
    const again = mount(<Probe />, queryClient);
    await again.user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(titles()).toEqual(['Abortada']));
    expect(cursor()).toBe('c6');
    stale.release(page([first], { nextCursor: 'c1' }));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    expect(titles()).toEqual(['Abortada']);
    expect(cursor()).toBe('c6');
  });
});

describe('o mesmo alerta mais de uma vez', () => {
  it('um alerta que a busca achou e a primeira leitura também tem aparece uma vez só', async () => {
    const both = DECISION();
    const other = alert({ kind: 'execution_aborted', title: 'Abortada' });
    const api = simulateApi();
    api.respond(LIST, page([both, other]));
    const { user } = mount(<Probe head={{ items: [both], next_cursor: 'c0', unread_count: 1 }} />);

    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    await waitFor(() => expect(titles()).toEqual(['Abortada']));
  });

  it('duas buscas que trazem o mesmo alerta guardam uma linha só', async () => {
    const repeated = DECISION();
    const next = alert({ kind: 'execution_aborted', title: 'Abortada' });
    const api = simulateApi();
    let reads = 0;
    // Each search reads 5 pages: the 5th of the first has the alert, the 5th of the second has it again, and a new one.
    api.respond(LIST, () => {
      reads += 1;
      const items = reads === 5 ? [repeated] : reads === 10 ? [repeated, next] : [];
      return page(items, { nextCursor: `c${reads}` });
    });
    const { user } = mount();

    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(cursor()).toBe('c5'));
    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    await waitFor(() => expect(cursor()).toBe('c10'));
    expect(titles()).toEqual(['Decisão', 'Abortada']);
  });
});
