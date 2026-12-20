import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FluxoModule } from '../FluxoCalculo';
import { API, json, sessionWith, simulateApi, simulateWidth } from '../module.test-support';
import { DEBUG_ROUTE_PATH, RoutedExecutions, RoutedWorkflows, WORKFLOW_EDITOR_PATH, type ScreenDefinition } from '../screens';

// A screen that takes the whole module (the editor and **Depurar**) and fails while it draws: the message also has **Voltar**, which goes
// where the back arrow of the screen's own bar goes. The screens themselves have their own tests; here they only fail on command.
const broken = { now: true };

vi.mock('../../editor', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../editor')>()),
  Editor: ({ workflowId, onBack }: { workflowId: string; onBack: () => void }) => {
    if (broken.now) throw new TypeError('Cannot read properties of undefined (reading "name")');
    return (
      <section aria-label="Editor de teste">
        <p>Editando {workflowId}</p>
        <button type="button" onClick={onBack}>
          Voltar para a visão geral
        </button>
      </section>
    );
  },
}));

vi.mock('../../executions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../executions')>()),
  RecordDebug: ({ onBack }: { onBack: () => void }) => {
    if (broken.now) throw new TypeError('Cannot read properties of undefined (reading "trace")');
    return (
      <section aria-label="Depurar de teste">
        <button type="button" onClick={onBack}>
          Voltar para a execução
        </button>
      </section>
    );
  },
}));

const WORKFLOW_ID = '3c9d1e2f-7a8b-4c5d-9e0f-1a2b3c4d5e6f';
const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c31';
const RESULT_KEY = 'a'.repeat(64);
const PERMISSIONS = ['workflows.view', 'workflows.edit', 'executions.view', 'traces.view'];

/** Shows where the module is, since in memory the address bar does not say. */
function Where() {
  const { pathname } = useLocation();
  return <p data-testid="where">{pathname}</p>;
}

function GoTo({ path, label }: { path: string; label: string }) {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate(path)}>
      {label}
    </button>
  );
}

const screens: readonly ScreenDefinition[] = [
  {
    id: 'start',
    label: 'Começo',
    path: 'start',
    icon: null,
    content: (
      <>
        <GoTo path={`/workflows/${WORKFLOW_ID}/editor`} label="Ir ao editor" />
        <GoTo path={`/executions/${EXECUTION_ID}/records/${RESULT_KEY}/debug`} label="Ir à Depurar" />
      </>
    ),
  },
  {
    id: 'workflows',
    label: 'Workflows',
    path: 'workflows',
    icon: null,
    nested: true,
    fullScreenPath: WORKFLOW_EDITOR_PATH,
    content: (
      <>
        <Where />
        <RoutedWorkflows />
      </>
    ),
  },
  {
    id: 'executions',
    label: 'Execuções',
    path: 'executions',
    icon: null,
    nested: true,
    fullScreenPath: DEBUG_ROUTE_PATH,
    content: (
      <>
        <Where />
        <RoutedExecutions />
      </>
    ),
  },
];

beforeEach(() => {
  broken.now = true;
  simulateWidth(1440);
  window.history.replaceState(null, '', '/sistema-do-cliente');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  simulateApi({ 'GET /v1/session': json(sessionWith(PERMISSIONS)) });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Mode = { name: string; token?: string };
const MODES: Mode[] = [{ name: 'na casca' }, { name: 'incorporado, com navegação em memória', token: 'token-de-incorporacao' }];

async function openFullScreen(button: string, mode: Mode) {
  const user = userEvent.setup({ delay: null });
  render(<FluxoModule apiUrl={API} navigation="memory" token={mode.token} screens={screens} screen="start" />);
  await user.click(await screen.findByRole('button', { name: button }));
  return user;
}

describe.each(MODES)('tela cheia que falha ao desenhar, $name', (mode) => {
  it('o editor mostra a mensagem em tela cheia, com Voltar e Tentar de novo, e o Voltar cai na Visão geral', async () => {
    const user = await openFullScreen('Ir ao editor', mode);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível mostrar esta tela.');
    expect(screen.queryByRole('navigation', { name: 'Navegação principal' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Voltar' }));

    expect(screen.queryByText('Não foi possível mostrar esta tela.')).not.toBeInTheDocument();
    expect(await screen.findByTestId('where')).toHaveTextContent(`/workflows/${WORKFLOW_ID}`);
    expect(screen.getByTestId('where')).not.toHaveTextContent('/editor');
  });

  it('a Depurar mostra a mensagem com Voltar, que cai no painel da execução', async () => {
    const user = await openFullScreen('Ir à Depurar', mode);

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível mostrar esta tela.');
    await user.click(screen.getByRole('button', { name: 'Voltar' }));

    expect(await screen.findByTestId('where')).toHaveTextContent(`/executions/${EXECUTION_ID}`);
    expect(screen.getByTestId('where')).not.toHaveTextContent('/debug');
    expect(screen.queryByText('Não foi possível mostrar esta tela.')).not.toBeInTheDocument();
  });

  it('Tentar de novo na tela cheia desenha o editor outra vez quando a causa some', async () => {
    const user = await openFullScreen('Ir ao editor', mode);
    await screen.findByRole('alert');

    broken.now = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByRole('region', { name: 'Editor de teste' })).toBeInTheDocument();
    expect(screen.queryByText('Não foi possível mostrar esta tela.')).not.toBeInTheDocument();
  });
});

describe('Voltar só aparece em tela cheia', () => {
  it('numa tela com menu, a mensagem não tem Voltar', async () => {
    const faulty: readonly ScreenDefinition[] = [
      { id: 'faulty', label: 'Defeituosa', path: 'faulty', icon: null, content: <Broken /> },
    ];
    render(<FluxoModule apiUrl={API} navigation="memory" screens={faulty} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível mostrar esta tela.');
    expect(screen.queryByRole('button', { name: 'Voltar' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Navegação principal' })).getByRole('link', { name: 'Defeituosa' })).toBeInTheDocument();
  });
});

function Broken(): never {
  throw new TypeError('quebrou');
}
