// The search for older pending alerts (F229, E11-25): what the marking does to what it found, and the answers that arrive late.
import '@testing-library/jest-dom/vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

function mount(element = <Probe />, queryClient = createQueryClient()) {
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  const user = userEvent.setup({ delay: null });
  const view = render(
    <FluxoRoot theme="light">
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>{element}</QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
  return { user, queryClient, view };
}

const found = () => within(screen.getByRole('list', { name: 'Achados' }));
const titles = () => found().queryAllByRole('listitem').map((item) => item.textContent);
const cursor = () => screen.getByLabelText('Cursor').textContent;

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
