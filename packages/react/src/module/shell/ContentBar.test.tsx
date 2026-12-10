import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { useExecution } from '../../executions';
import { useSession } from '../../session';
import { FluxoModule } from '../FluxoCalculo';
import { EmbeddedLayout } from '../embedded/EmbeddedLayout';
import { ModuleProvider } from '../ModuleProvider';
import { API, json, sessionWith, simulateApi, simulateWidth } from '../module.test-support';
import type { ScreenDefinition } from '../screens';

// The first render of the module pays for the root, the router and Radix: a longer wait on the first sight (F43, D12).
const SLOW = { timeout: 4000 };

const CAMPAIGN = { id: '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d01', name: 'Campanha de referência — versões' };
const SCORING = { id: '3c9d1e2f-7a8b-4c5d-9e0f-1a2b3c4d5e6f', name: 'Pontuação de exemplo' };
const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c90';
/** 10/12 at 14:00 in the browser time zone, as the path shows it. */
const CREATED_AT = new Date(2026, 11, 10, 14, 0, 0).toISOString();

/** Shows the address, so a test sees where the module went. */
function Where({ title }: { title: string }) {
  const { pathname } = useLocation();
  return (
    <>
      <h1>{title}</h1>
      <p data-testid="endereco">{pathname}</p>
    </>
  );
}

/** The panel of an execution, reading it as the real panel does (`useExecution`): the path takes the names from that cache. */
function ExecutionScreen() {
  const { pathname } = useLocation();
  const id = pathname.split('/')[2];
  const execution = useExecution(id ?? '');
  return id ? <Where title={execution.data ? 'Painel da execução' : 'Carregando painel'} /> : <Where title="Tela Execuções" />;
}

const screensUnderTest: readonly ScreenDefinition[] = [
  { id: 'home', label: 'Início', path: 'home', icon: null, content: <Where title="Tela Início" /> },
  {
    id: 'workflows',
    label: 'Workflows',
    path: 'workflows',
    icon: null,
    permission: 'workflows.view',
    nested: true,
    content: <Where title="Tela Workflows" />,
  },
  {
    id: 'executions',
    label: 'Execuções',
    path: 'executions',
    icon: null,
    permission: 'executions.view',
    nested: true,
    content: <ExecutionScreen />,
  },
  {
    id: 'states',
    label: 'Estados',
    path: 'states',
    icon: null,
    permission: 'states.view',
    nested: true,
    content: <Where title="Tela Estados" />,
  },
  {
    id: 'catalog',
    label: 'Catálogo',
    path: 'catalog',
    icon: null,
    permission: 'connections.view',
    nested: true,
    content: <Where title="Tela Catálogo" />,
  },
];

const ALL = ['workflows.view', 'executions.view', 'states.view', 'connections.view'];

function execution() {
  return {
    id: EXECUTION_ID,
    workflow_id: CAMPAIGN.id,
    workflow_name: CAMPAIGN.name,
    status: 'completed',
    mode: 'batch',
    created_at: CREATED_AT,
  };
}

function workflowSummary(workflow: { id: string; name: string }) {
  const when = '2026-11-18T14:05:00Z';
  const by = { id: '5f0c2a8e-4b1d-4c3e-9a77-1d2e3f4a5b6c', name: 'Ana Souza' };
  return {
    ...workflow,
    objective: null,
    kind: 'batch',
    updated_at: when,
    updated_by: by,
    draft: { revision: 2, updated_at: when, updated_by: by, node_count: 3, problem_count: 0 },
    published_version: null,
    open_version: null,
  };
}

function simulateAll(permissions = ALL) {
  return simulateApi({
    'GET /v1/session': json(sessionWith(permissions)),
    [`GET /v1/executions/${EXECUTION_ID}`]: json(execution()),
    'GET /v1/notifications': json({ items: [], next_cursor: null, unread_count: 0 }),
    'GET /v1/workflows': json({ items: [workflowSummary(SCORING), workflowSummary(CAMPAIGN)], next_cursor: null }),
    'GET /v1/states': json({ items: [], next_cursor: null }),
    'GET /v1/datasets': json({ items: [], next_cursor: null }),
  });
}

/** The shell (`url` navigation) open at `path`. */
function renderShell(path: string) {
  window.history.replaceState(null, '', path);
  const user = userEvent.setup({ delay: null });
  render(<FluxoModule apiUrl={API} navigation="url" screens={screensUnderTest} />);
  return { user };
}

const path = () => screen.getByRole('navigation', { name: 'Caminho' });

beforeEach(() => {
  simulateWidth(1440);
  document.cookie = 'fc_csrf=csrf-de-teste; path=/';
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
  document.cookie = 'fc_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
});

describe('caminho na barra do conteúdo (E11-25)', () => {
  it('numa execução: Workflows / nome do workflow / Execuções / quando, cada nível um link e o último sem link', async () => {
    simulateAll();
    renderShell(`/executions/${EXECUTION_ID}`);

    await screen.findByRole('heading', { name: 'Painel da execução' }, SLOW);
    const nav = path();
    await waitFor(() => expect(within(nav).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Workflows',
      CAMPAIGN.name,
      'Execuções',
      '10/12 14:00',
    ]));
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Workflows', '/workflows'],
      [CAMPAIGN.name, `/workflows/${CAMPAIGN.id}`],
      ['Execuções', `/workflows/${CAMPAIGN.id}/executions`],
    ]);
    const current = within(nav).getByText('10/12 14:00');
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(current).toHaveAttribute('datetime', CREATED_AT);
    expect(current.closest('a')).toBeNull();
  });

  it('o link de um nível leva à tela dele', async () => {
    simulateAll();
    const { user } = renderShell(`/executions/${EXECUTION_ID}`);

    await screen.findByRole('heading', { name: 'Painel da execução' }, SLOW);
    await user.click(await within(path()).findByRole('link', { name: 'Execuções' }));
    expect(await screen.findByRole('heading', { name: 'Tela Workflows' })).toBeInTheDocument();
    expect(screen.getByTestId('endereco')).toHaveTextContent(`/workflows/${CAMPAIGN.id}/executions`);
  });

  it('em tela estreita, corta o meio com reticências, que abrem os níveis escondidos', async () => {
    simulateWidth(900);
    simulateAll();
    const { user } = renderShell(`/executions/${EXECUTION_ID}`);

    await screen.findByRole('heading', { name: 'Painel da execução' }, SLOW);
    const more = await within(path()).findByRole('button', { name: 'Mais 1 nível do caminho' });
    expect(more).toHaveTextContent('…');
    expect(within(path()).queryByText(CAMPAIGN.name)).not.toBeInTheDocument();
    expect(within(path()).getAllByRole('link').map((link) => link.textContent)).toEqual(['Workflows', 'Execuções']);
    expect(within(path()).getByText('10/12 14:00')).toHaveAttribute('aria-current', 'page');

    await user.click(more);
    await user.click(await screen.findByRole('menuitem', { name: CAMPAIGN.name }));
    expect(await screen.findByRole('heading', { name: 'Tela Workflows' })).toBeInTheDocument();
    expect(screen.getByTestId('endereco')).toHaveTextContent(`/workflows/${CAMPAIGN.id}`);
  });

  it('sem acesso a Workflows, a execução fica sob Execuções', async () => {
    simulateAll(['executions.view']);
    renderShell(`/executions/${EXECUTION_ID}`);

    await screen.findByRole('heading', { name: 'Painel da execução' }, SLOW);
    await waitFor(() => expect(within(path()).getByText('10/12 14:00')).toBeInTheDocument());
    expect(within(path()).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Execuções', '/executions'],
    ]);
    expect(within(path()).queryByText('Workflows')).not.toBeInTheDocument();
  });

  it('numa tela do menu, mostra só o nome dela, sem link', async () => {
    simulateAll();
    renderShell('/home');

    await screen.findByRole('heading', { name: 'Tela Início' }, SLOW);
    expect(within(path()).getByText('Início')).toHaveAttribute('aria-current', 'page');
    expect(within(path()).queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('busca Ctrl K (E11-25)', () => {
  it('abre com Ctrl K, filtra "camp", Enter abre o workflow; o foco começa no campo', async () => {
    const api = simulateAll();
    const { user } = renderShell('/home');
    await screen.findByRole('heading', { name: 'Tela Início' }, SLOW);

    await user.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Buscar' });
    const field = within(dialog).getByRole('combobox', { name: 'Buscar workflows, estados, datasets e telas' });
    expect(field).toHaveFocus();
    // The lists that already exist, only for the screens the person sees.
    await within(dialog).findByRole('option', { name: CAMPAIGN.name });
    expect(api.calls()).toEqual(expect.arrayContaining(['GET /v1/workflows', 'GET /v1/states', 'GET /v1/datasets']));

    await user.type(field, 'camp');
    expect(within(dialog).getAllByRole('option').map((option) => option.textContent)).toEqual([CAMPAIGN.name]);
    expect(within(dialog).getByRole('option', { name: CAMPAIGN.name })).toHaveAttribute('aria-selected', 'true');
    expect(field).toHaveAttribute('aria-activedescendant', within(dialog).getByRole('option', { name: CAMPAIGN.name }).id);

    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByRole('heading', { name: 'Tela Workflows' })).toBeInTheDocument();
    expect(screen.getByTestId('endereco')).toHaveTextContent(`/workflows/${CAMPAIGN.id}`);
  });

  it('as setas escolhem entre os resultados, sem distinguir acentos', async () => {
    simulateAll();
    const { user } = renderShell('/home');
    await screen.findByRole('heading', { name: 'Tela Início' }, SLOW);

    await user.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Buscar' });
    await within(dialog).findByRole('option', { name: CAMPAIGN.name });
    await user.keyboard('e');
    // "e" is in Execuções, Estados, Pontuação de exemplo and Campanha de referência — versões.
    const names = () => within(dialog).getAllByRole('option').map((option) => option.textContent);
    expect(names()).toEqual(['Execuções', 'Estados', SCORING.name, CAMPAIGN.name]);
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(within(dialog).getByRole('option', { name: SCORING.name })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowUp}');
    expect(within(dialog).getByRole('option', { name: 'Estados' })).toHaveAttribute('aria-selected', 'true');

    await user.clear(within(dialog).getByRole('combobox'));
    await user.keyboard('pontuacao');
    expect(names()).toEqual([SCORING.name]);
    await user.keyboard('{Enter}');
    expect(await screen.findByTestId('endereco')).toHaveTextContent(`/workflows/${SCORING.id}`);
  });

  it('Esc fecha e devolve o foco para onde estava', async () => {
    simulateAll();
    const { user } = renderShell('/home');
    await screen.findByRole('heading', { name: 'Tela Início' }, SLOW);
    const toggle = screen.getByRole('button', { name: 'Recolher menu' });
    toggle.focus();

    await user.keyboard('{Control>}k{/Control}');
    await screen.findByRole('dialog', { name: 'Buscar' });
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toggle).toHaveFocus();
  });

  it('abre com ⌘K (Mac) e pelo botão Buscar da barra', async () => {
    simulateAll();
    const { user } = renderShell('/home');
    await screen.findByRole('heading', { name: 'Tela Início' }, SLOW);

    await user.keyboard('{Meta>}k{/Meta}');
    expect(await screen.findByRole('dialog', { name: 'Buscar' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const button = screen.getByRole('button', { name: 'Buscar' });
    expect(button).toHaveAttribute('aria-keyshortcuts', 'Control+K Meta+K');
    await user.click(button);
    expect(await screen.findByRole('dialog', { name: 'Buscar' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(button).toHaveFocus());
  });

  it('só busca nas listas das telas que a pessoa vê', async () => {
    const api = simulateAll(['workflows.view']);
    const { user } = renderShell('/home');
    await screen.findByRole('heading', { name: 'Tela Início' }, SLOW);

    await user.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Buscar' });
    await within(dialog).findByRole('option', { name: CAMPAIGN.name });
    expect(within(dialog).getAllByRole('group').map((group) => group.getAttribute('aria-labelledby') && group.firstChild?.textContent)).toEqual([
      'Telas',
      'Workflows',
    ]);
    expect(api.calls()).not.toContain('GET /v1/states');
    expect(api.calls()).not.toContain('GET /v1/datasets');
  });

  it('sem nada que combine, diz que não encontrou', async () => {
    simulateAll();
    const { user } = renderShell('/home');
    await screen.findByRole('heading', { name: 'Tela Início' }, SLOW);

    await user.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Buscar' });
    await within(dialog).findByRole('option', { name: CAMPAIGN.name });
    await user.keyboard('xyz');
    expect(within(dialog).queryByRole('option')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('status')).toHaveTextContent('Nada encontrado para "xyz".');
  });
});

describe('incorporado (E11-25)', () => {
  const EMBED_TOKEN = 'token-de-teste';

  it('sem a prop commandPalette, o atalho não abre a busca e não há botão Buscar', async () => {
    simulateAll();
    const user = userEvent.setup({ delay: null });
    render(<FluxoModule apiUrl={API} token={EMBED_TOKEN} screens={screensUnderTest} />);
    await screen.findByRole('heading', { name: 'Tela Início' }, SLOW);

    await user.keyboard('{Control>}k{/Control}');
    await user.keyboard('{Meta>}k{/Meta}');
    expect(screen.queryByRole('dialog', { name: 'Buscar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Buscar' })).not.toBeInTheDocument();
  });

  function renderEmbedded(initialPath: string, commandPalette: boolean) {
    const user = userEvent.setup({ delay: null });
    render(
      <ModuleProvider apiUrl={API} token={EMBED_TOKEN}>
        <SessionGate>
          <MemoryRouter initialEntries={[initialPath]}>
            <Routes>
              <Route element={<EmbeddedLayout screens={screensUnderTest} commandPalette={commandPalette} />}>
                {screensUnderTest.map((definition) => (
                  <Route key={definition.id} path={`${definition.path}/*`} element={definition.content} />
                ))}
              </Route>
            </Routes>
          </MemoryRouter>
        </SessionGate>
      </ModuleProvider>,
    );
    return { user };
  }

  it('com a prop commandPalette, Ctrl K abre a busca e Enter navega dentro do módulo', async () => {
    simulateAll();
    const { user } = renderEmbedded('/home', true);
    await screen.findByRole('heading', { name: 'Tela Início' }, SLOW);

    await user.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Buscar' });
    await within(dialog).findByRole('option', { name: CAMPAIGN.name });
    await user.keyboard('camp{Enter}');
    expect(await screen.findByTestId('endereco')).toHaveTextContent(`/workflows/${CAMPAIGN.id}`);
    expect(screen.getByRole('button', { name: 'Buscar' })).toBeInTheDocument();
  });

  it('mostra o caminho acima da tela quando ela fica abaixo da aba', async () => {
    simulateAll();
    renderEmbedded(`/executions/${EXECUTION_ID}`, false);

    await screen.findByRole('heading', { name: 'Painel da execução' }, SLOW);
    const nav = await screen.findByRole('navigation', { name: 'Caminho' });
    await waitFor(() => expect(within(nav).getByText('10/12 14:00')).toHaveAttribute('aria-current', 'page'));
    expect(within(nav).getByRole('link', { name: CAMPAIGN.name })).toHaveAttribute('href', `/workflows/${CAMPAIGN.id}`);
  });

  it('numa tela que é a própria aba, não repete o nome dela no caminho', async () => {
    simulateAll();
    renderEmbedded('/home', false);

    await screen.findByRole('heading', { name: 'Tela Início' }, SLOW);
    expect(screen.queryByRole('navigation', { name: 'Caminho' })).not.toBeInTheDocument();
  });
});

/** The layout needs the session (permissions, generation): waits for it, as the module does. */
function SessionGate({ children }: { children: ReactNode }) {
  const session = useSession();
  return session.data ? <>{children}</> : null;
}
