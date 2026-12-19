import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FluxoModule } from '../FluxoCalculo';
import { API, headquartersSession, json, simulateApi, simulateWidth } from '../module.test-support';
import type { ScreenDefinition } from '../screens';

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
