import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FluxoModule } from '../FluxoCalculo';
import { API, headquartersSession, json, simulateApi, simulateWidth } from '../module.test-support';
import type { ScreenDefinition } from '../screens';
import { RETRY_DEADLINE_MS, ScreenBoundary } from './boundaries';
import { discardClosedScreens } from './discardClosedScreens';

const TITLE = 'Não foi possível mostrar esta tela.';
const DESCRIPTION = 'Tente de novo. Se o erro continuar, fale com o suporte.';

/** The cause of the failure: while `broken.now` is true, the screen throws when it draws. */
const broken = { now: true };

function Faulty() {
  if (broken.now) throw new TypeError("Cannot read properties of undefined (reading 'name') segredo-do-registro");
  return <h1>Tela com defeito, agora inteira</h1>;
}

const screens: readonly ScreenDefinition[] = [
  { id: 'home', label: 'Início', path: 'home', icon: null, content: <h1>Tela Início</h1> },
  { id: 'faulty', label: 'Defeituosa', path: 'faulty', icon: null, content: <Faulty /> },
];

let consoleError: { mock: { calls: unknown[][] } };

beforeEach(() => {
  broken.now = true;
  simulateWidth(1440);
  window.history.replaceState(null, '', '/sistema-do-cliente');
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  simulateApi({ 'GET /v1/session': json(headquartersSession) });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderHostPage(props: { token?: string; screens?: readonly ScreenDefinition[]; screen?: string } = {}) {
  const user = userEvent.setup({ delay: null });
  render(
    <>
      <p>Cabeçalho do sistema do cliente</p>
      <FluxoModule apiUrl={API} navigation="memory" screens={props.screens ?? screens} screen="faulty" {...props} />
    </>,
  );
  return { user };
}

describe('limite de erro da área de conteúdo', () => {
  it('uma tela que falha ao desenhar mostra a mensagem no lugar dela e o menu continua', async () => {
    renderHostPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(TITLE);
    expect(alert).toHaveTextContent(DESCRIPTION);
    expect(within(screen.getByRole('navigation', { name: 'Navegação principal' })).getByRole('link', { name: 'Início' })).toBeInTheDocument();
    expect(screen.getByText('Cabeçalho do sistema do cliente')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tela com defeito, agora inteira' })).not.toBeInTheDocument();
  });

  it('a mensagem recebe o foco e não mostra o texto do erro', async () => {
    renderHostPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveFocus();
    expect(document.body).not.toHaveTextContent('segredo-do-registro');
    expect(document.body).not.toHaveTextContent('Cannot read properties');
  });

  it('o erro vai para o console.error uma vez só', async () => {
    renderHostPage();
    await screen.findByRole('alert');

    const reports = consoleError.mock.calls.filter((call) => call.some((part: unknown) => String(part).includes('segredo-do-registro')));
    expect(reports).toHaveLength(1);
  });

  it('Tentar de novo desenha a tela outra vez depois que a causa some', async () => {
    const { user } = renderHostPage();
    await screen.findByRole('alert');

    broken.now = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByRole('heading', { name: 'Tela com defeito, agora inteira' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('Tentar de novo com a causa ainda lá volta a mensagem, sem laço, com o foco nela', async () => {
    const { user } = renderHostPage();
    await screen.findByRole('alert');

    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(TITLE);
    expect(alert).toHaveFocus();
  });

  it('mudar de tela pelo menu sai do erro, e voltar à tela com a causa ainda lá mostra a mensagem de novo', async () => {
    const { user } = renderHostPage();
    await screen.findByRole('alert');
    const menu = screen.getByRole('navigation', { name: 'Navegação principal' });

    await user.click(within(menu).getByRole('link', { name: 'Início' }));
    expect(await screen.findByRole('heading', { name: 'Tela Início' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.click(within(menu).getByRole('link', { name: 'Defeituosa' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(TITLE);
  });

  it('embutido, com abas, a falha também deixa as abas e o sistema do cliente de pé', async () => {
    renderHostPage({ token: 'token-de-incorporacao' });

    expect(await screen.findByRole('alert')).toHaveTextContent(TITLE);
    expect(screen.getByRole('tablist', { name: 'Telas do Fluxo de Cálculo' })).toBeInTheDocument();
    expect(screen.getByText('Cabeçalho do sistema do cliente')).toBeInTheDocument();
  });
});

describe('limite de erro do módulo inteiro', () => {
  it('um erro fora da área de conteúdo nunca chega ao sistema do cliente', async () => {
    // The sidebar item of a screen with a label that is not text breaks the menu, which is outside the content area.
    const badMenu: readonly ScreenDefinition[] = [
      { id: 'home', label: { not: 'text' } as unknown as string, path: 'home', icon: null, content: <h1>Tela Início</h1> },
    ];
    renderHostPage({ screens: badMenu, screen: 'home' });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(TITLE);
    expect(alert).toHaveTextContent(DESCRIPTION);
    expect(alert).toHaveFocus();
    expect(screen.getByText('Cabeçalho do sistema do cliente')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });
});

describe('Tentar de novo e as respostas guardadas', () => {
  const answers = { bad: true };

  function Thing() {
    const thing = useQuery({
      queryKey: ['thing'],
      queryFn: () => fetch(new Request(`${API}/v1/thing`)).then((response) => response.json() as Promise<{ name?: string }>),
    });
    if (thing.isPending) return <p>Carregando a coisa</p>;
    // The answer without `name` is a bad answer: drawing it fails.
    return <h1>{thing.data!.name!.toUpperCase()}</h1>;
  }

  const cacheScreens: readonly ScreenDefinition[] = [
    { id: 'thing', label: 'Coisa', path: 'thing', icon: null, content: <Thing /> },
    { id: 'executions', label: 'Execuções', path: 'executions', icon: null, content: <h1>Tela Execuções</h1> },
  ];

  function simulate() {
    answers.bad = true;
    return simulateApi({
      'GET /v1/session': json(headquartersSession),
      'GET /v1/notifications': json({ items: [], next_cursor: null, unread_count: 0 }),
      'GET /v1/thing': () => json(answers.bad ? {} : { name: 'coisa certa' }),
    });
  }

  it('uma resposta ruim seguida de uma boa: a tela volta, porque a resposta ruim guardada foi descartada', async () => {
    const api = simulate();
    const user = userEvent.setup({ delay: null });
    render(<FluxoModule apiUrl={API} navigation="memory" screens={cacheScreens} screen="thing" />);
    await screen.findByRole('alert');

    answers.bad = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByRole('heading', { name: 'COISA CERTA' })).toBeInTheDocument();
    expect(api.calls().filter((call) => call === 'GET /v1/thing')).toHaveLength(2);
  });

  it('o que ainda está em uso fora da tela (a sessão e o sino) é buscado de novo sem sumir', async () => {
    const api = simulate();
    const user = userEvent.setup({ delay: null });
    render(<FluxoModule apiUrl={API} navigation="memory" screens={cacheScreens} screen="thing" />);
    await screen.findByRole('alert');
    await waitFor(() => expect(api.calls()).toContain('GET /v1/notifications'));
    const before = api.calls();

    answers.bad = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await screen.findByRole('heading', { name: 'COISA CERTA' });

    const after = api.calls().slice(before.length);
    expect([...after].sort()).toEqual(['GET /v1/notifications', 'GET /v1/session', 'GET /v1/thing']);
    expect(screen.getByRole('button', { name: 'Trocar cliente. Atual: Matriz' })).toBeInTheDocument();
  });

  it('a resposta que a tela de fora também usa é buscada de novo, e a tela de fora não pisca', async () => {
    // The outer screen reads the same answer the fallen one does: the query has an observer, so it is not discarded.
    const drawn: string[] = [];
    function Outer() {
      const thing = useQuery({
        queryKey: ['thing'],
        queryFn: () => fetch(new Request(`${API}/v1/thing`)).then((response) => response.json() as Promise<{ name?: string }>),
      });
      drawn.push(thing.data === undefined ? 'vazia' : 'com dado');
      return (
        <>
          <p>Tela de fora</p>
          {thing.data ? (
            <ScreenBoundary>
              <Thing />
            </ScreenBoundary>
          ) : null}
        </>
      );
    }
    const api = simulate();
    const user = userEvent.setup({ delay: null });
    render(<FluxoModule apiUrl={API} navigation="memory" screens={[{ id: 'thing', label: 'Coisa', path: 'thing', icon: null, content: <Outer /> }]} screen="thing" />);
    await screen.findByRole('alert');
    const before = drawn.length;

    answers.bad = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByRole('heading', { name: 'COISA CERTA' })).toBeInTheDocument();
    expect(drawn.slice(before)).not.toContain('vazia');
    // The bad one, the one read again before the screen comes back and, maybe, the one of the screen mounting again.
    expect(api.calls().filter((call) => call === 'GET /v1/thing').length).toBeGreaterThanOrEqual(2);
  });

  it('as respostas de uma tela que ainda está aberta ficam: só as das telas fechadas saem', async () => {
    simulate();
    const client = new QueryClient();
    client.setQueryData(['closed'], 'x');
    const open = renderHook(() => useQuery({ queryKey: ['open'], queryFn: () => 'y' }), {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(open.result.current.data).toBe('y'));
    client.setQueryData(['memory'], 'kept');
    client.getQueryCache().find({ queryKey: ['memory'] })!.setOptions({ gcTime: Infinity });

    discardClosedScreens(client);

    expect(client.getQueryData(['closed'])).toBeUndefined();
    expect(client.getQueryData(['open'])).toBe('y');
    expect(client.getQueryData(['memory'])).toBe('kept');
  });
});

describe('foco depois do Tentar de novo', () => {
  it('quando a tela volta, o foco vai para a região da tela, não para o body', async () => {
    const user = userEvent.setup({ delay: null });
    render(<FluxoModule apiUrl={API} navigation="memory" screens={screens} screen="faulty" />);
    await screen.findByRole('alert');

    broken.now = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    await screen.findByRole('heading', { name: 'Tela com defeito, agora inteira' });
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it('incorporado, o foco vai para o painel da aba', async () => {
    const user = userEvent.setup({ delay: null });
    render(<FluxoModule apiUrl={API} token="token-de-incorporacao" navigation="memory" screens={screens} screen="faulty" />);
    await screen.findByRole('alert');

    broken.now = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    await screen.findByRole('heading', { name: 'Tela com defeito, agora inteira' });
    expect(document.activeElement).toBe(screen.getByRole('tabpanel'));
  });
});

describe('abas do módulo incorporado, navegação em memória', () => {
  it('mudar de tela pelas abas sai do erro, e voltar à tela com a causa ainda lá mostra a mensagem de novo', async () => {
    const user = userEvent.setup({ delay: null });
    render(<FluxoModule apiUrl={API} token="token-de-incorporacao" navigation="memory" screens={screens} screen="faulty" />);
    await screen.findByRole('alert');
    const tabs = screen.getByRole('tablist', { name: 'Telas do Fluxo de Cálculo' });

    await user.click(within(tabs).getByRole('tab', { name: 'Início' }));
    expect(await screen.findByRole('heading', { name: 'Tela Início' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.click(within(tabs).getByRole('tab', { name: 'Defeituosa' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(TITLE);
  });
});

describe('o Tentar de novo não toca na página do hospedeiro', () => {
  const menu = { broken: false };
  // Its label is not text while `menu.broken`: the menu (outside the content area) fails to draw.
  const outsideScreens: readonly ScreenDefinition[] = [
    {
      id: 'home',
      get label() {
        return menu.broken ? ({ not: 'text' } as unknown as string) : 'Início';
      },
      path: 'home',
      icon: null,
      content: <h1>Tela Início</h1>,
    },
  ];

  const hosts = [
    ['main', (children: ReactNode) => <main data-testid="host">{children}</main>],
    ['section com aria-label', (children: ReactNode) => <section data-testid="host" aria-label="Página do cliente">{children}</section>],
  ] as const;
  const modes = [['na casca', undefined], ['incorporado', 'token-de-incorporacao']] as const;

  describe.each(hosts)('dentro de um %s do hospedeiro', (_name, wrap) => {
    describe.each(modes)('%s', (_mode, token) => {
      it('erro fora da área da tela: depois do Tentar de novo, o hospedeiro não ganha atributo nem foco', async () => {
        menu.broken = true;
        const user = userEvent.setup({ delay: null });
        render(wrap(<FluxoModule apiUrl={API} token={token} navigation="memory" screens={outsideScreens} screen="home" />));
        await screen.findByRole('alert');

        menu.broken = false;
        await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

        expect(await screen.findByRole('heading', { name: 'Tela Início' })).toBeInTheDocument();
        const host = screen.getByTestId('host');
        expect(host).not.toHaveAttribute('tabindex');
        expect(host).not.toHaveFocus();
        expect(document.activeElement).not.toBe(host);
      });

      it('erro dentro da área da tela: o foco vai para a região do módulo, nunca para o hospedeiro', async () => {
        const user = userEvent.setup({ delay: null });
        render(wrap(<FluxoModule apiUrl={API} token={token} navigation="memory" screens={screens} screen="faulty" />));
        await screen.findByRole('alert');

        broken.now = false;
        await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

        await screen.findByRole('heading', { name: 'Tela com defeito, agora inteira' });
        const host = screen.getByTestId('host');
        expect(host).not.toHaveAttribute('tabindex');
        expect(host).not.toHaveFocus();
        expect(host.contains(document.activeElement)).toBe(true);
        expect(document.activeElement).not.toBe(host);
        expect(document.activeElement?.closest('.fc-root')).not.toBeNull();
      });
    });
  });
});

describe('a região do foco', () => {
  it('um clique que não foca o botão (Safari e Firefox no macOS) leva o foco à região do mesmo jeito', async () => {
    render(<FluxoModule apiUrl={API} navigation="memory" screens={screens} screen="faulty" />);
    await screen.findByRole('alert');

    broken.now = false;
    // `fireEvent` clicks without focusing the button: the focus is still on the `body`.
    act(() => (document.activeElement as HTMLElement).blur());
    expect(document.activeElement).toBe(document.body);
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    await screen.findByRole('heading', { name: 'Tela com defeito, agora inteira' });
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it('o tabindex que o código pôs sai quando o foco sai; o que já existia não é mexido', async () => {
    const user = userEvent.setup({ delay: null });
    render(<FluxoModule apiUrl={API} navigation="memory" screens={screens} screen="faulty" />);
    await screen.findByRole('alert');
    broken.now = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await screen.findByRole('heading', { name: 'Tela com defeito, agora inteira' });
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('tabindex', '-1');

    await user.click(within(screen.getByRole('navigation', { name: 'Navegação principal' })).getByRole('link', { name: 'Início' }));

    expect(main).not.toHaveAttribute('tabindex');
  });

  it('uma região que já tinha tabindex fica com o dela', async () => {
    const user = userEvent.setup({ delay: null });
    render(<FluxoModule apiUrl={API} token="token-de-incorporacao" navigation="memory" screens={screens} screen="faulty" />);
    await screen.findByRole('alert');
    const panel = screen.getByRole('tabpanel');
    panel.setAttribute('tabindex', '0');
    broken.now = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await screen.findByRole('heading', { name: 'Tela com defeito, agora inteira' });
    act(() => panel.blur());

    expect(panel).toHaveAttribute('tabindex', '0');
  });
});

describe('discardClosedScreens com busca em andamento', () => {
  it('mantém a consulta que está buscando: quem espera a busca não recebe CancelledError, e a resposta ruim antiga não fica', async () => {
    const client = new QueryClient();
    client.setQueryData(['draft'], { bad: true });
    let deliver: (value: { good: true }) => void = () => undefined;
    const fetching = client.fetchQuery({
      queryKey: ['draft'],
      staleTime: 0,
      queryFn: () => new Promise<{ good: true }>((resolve) => (deliver = resolve)),
    });
    client.setQueryData(['closed'], 'x');

    discardClosedScreens(client);

    expect(client.getQueryData(['closed'])).toBeUndefined();
    // The fetch goes on, but the answer kept from before is gone: the screen that comes back does not draw it.
    expect(client.getQueryCache().find({ queryKey: ['draft'] })).toBeDefined();
    expect(client.getQueryData(['draft'])).toBeUndefined();
    deliver({ good: true });
    await expect(fetching).resolves.toEqual({ good: true });
    expect(client.getQueryData(['draft'])).toEqual({ good: true });
  });
});

describe('o Tentar de novo não espera para sempre', () => {
  afterEach(() => vi.useRealTimers());

  /** A query outside the boundary that answers once and never again: reading it again never ends. */
  function Hanging() {
    useQuery({
      queryKey: ['hanging'],
      queryFn: () => (hanging.answered ? new Promise<string>(() => undefined) : ((hanging.answered = true), Promise.resolve('ok'))),
    });
    return null;
  }
  const hanging = { answered: false };

  function Other() {
    const navigate = useNavigate();
    return (
      <button type="button" onClick={() => void navigate('/outra')}>
        Ir para outra
      </button>
    );
  }

  async function renderWithHangingRead() {
    hanging.answered = false;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/uma']}>
          <Hanging />
          <Other />
          <ScreenBoundary>
            <Faulty />
          </ScreenBoundary>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByRole('alert');
    await waitFor(() => expect(client.getQueryData(['hanging'])).toBe('ok'));
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toHaveAttribute('aria-busy', 'true');
  }

  it('com uma consulta que nunca termina, desenha a tela outra vez depois de 10 s', async () => {
    await renderWithHangingRead();
    broken.now = false;

    await act(() => vi.advanceTimersByTimeAsync(RETRY_DEADLINE_MS - 1_000));
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toHaveAttribute('aria-busy', 'true');
    await act(() => vi.advanceTimersByTimeAsync(1_000));

    expect(await screen.findByRole('heading', { name: 'Tela com defeito, agora inteira' })).toBeInTheDocument();
    expect(RETRY_DEADLINE_MS).toBe(10_000);
  });

  it('mudar de rota solta o botão: a tela seguinte com erro não nasce carregando', async () => {
    await renderWithHangingRead();

    fireEvent.click(screen.getByRole('button', { name: 'Ir para outra' }));

    const retry = await screen.findByRole('button', { name: 'Tentar de novo' });
    await waitFor(() => expect(retry).not.toHaveAttribute('aria-busy'));
  });
});
