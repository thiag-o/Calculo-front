import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType, ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moduleExports from '..';
import type { StandaloneScreenProps } from './StandaloneScreens';
import { ADMIN_PERMISSIONS, API, json, sessionWith, simulateApi, simulateWidth } from '../module.test-support';

// An error while a standalone screen draws never reaches the host app page. The screens are the ones the package really exports (the
// public interface of the vertical, not a list written here): a new standalone screen without the protection turns this test red,
// because the content of each one is replaced by a screen that fails on command, and the message must show.

const failure = vi.hoisted(() => ({ mode: 'content' as 'content' | 'router' | 'none' }));

/** The content of every standalone screen, replaced by one that fails on command. */
function brokenScreen(): ReactElement {
  if (failure.mode === 'content') throw new TypeError('Cannot read properties of undefined (reading "name") segredo-do-registro');
  return <h1>Tela avulsa de teste</h1>;
}

vi.mock('../../session', async (original) => ({ ...(await original<typeof import('../../session')>()), SignIn: brokenScreen, ResetPassword: brokenScreen }));
vi.mock('../../home', async (original) => ({ ...(await original<typeof import('../../home')>()), Home: brokenScreen }));
vi.mock('../../admin', async (original) => ({ ...(await original<typeof import('../../admin')>()), Admin: brokenScreen }));
vi.mock('../../audit', async (original) => ({ ...(await original<typeof import('../../audit')>()), Audit: brokenScreen }));
vi.mock('../../catalog', async (original) => ({ ...(await original<typeof import('../../catalog')>()), Catalog: brokenScreen }));
vi.mock('../screens', async (original) => ({
  ...(await original<typeof import('../screens')>()),
  WorkflowsWithExecutions: brokenScreen,
  RoutedExecutions: brokenScreen,
  RoutedStates: brokenScreen,
  ReviewsWithVersion: brokenScreen,
}));
vi.mock('../router/ModuleRouter', async (original) => {
  const real = await original<typeof import('../router/ModuleRouter')>();
  return {
    ...real,
    ModuleRouter: (props: Parameters<typeof real.ModuleRouter>[0]) => {
      if (failure.mode === 'router') throw new TypeError('o roteador quebrou');
      return real.ModuleRouter(props);
    },
  };
});

/** The screens without a session: protected too, but without the module's provider, so without a region. */
const SIGNED_OUT = ['ResetPassword', 'SignIn'];

const standaloneScreens = Object.entries(moduleExports as Record<string, unknown>)
  .filter(([name, value]) => name !== 'FluxoCalculo' && !SIGNED_OUT.includes(name) && typeof value === 'function')
  .map(([name, value]) => [name, value as ComponentType<StandaloneScreenProps>] as const);

const TITLE = 'Não foi possível mostrar esta tela.';

beforeEach(() => {
  failure.mode = 'content';
  simulateWidth(1440);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  simulateApi({ 'GET /v1/session': json(sessionWith([...ADMIN_PERMISSIONS, 'states.view'])) });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderBesideHost(Screen: ComponentType<StandaloneScreenProps>) {
  return render(
    <>
      <p>Componente do sistema do cliente</p>
      <Screen apiUrl={API} />
    </>,
  );
}

describe('telas avulsas exportadas', () => {
  it('o pacote exporta as 8 telas avulsas (se mudar, este teste quer saber)', () => {
    expect(standaloneScreens.map(([name]) => name).sort()).toEqual(['Admin', 'Audit', 'Catalog', 'Executions', 'Home', 'Reviews', 'States', 'Workflows']);
  });

  describe.each(standaloneScreens)('<%s>', (_name, Screen) => {
    it('um erro ao desenhar o conteúdo mostra a mensagem na região da tela, sem texto do erro, e o sistema do cliente continua', async () => {
      renderBesideHost(Screen);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(TITLE);
      expect(alert).toHaveTextContent('Tente de novo. Se o erro continuar, fale com o suporte.');
      expect(alert).toHaveFocus();
      expect(alert.closest('section')).toHaveAttribute('aria-label');
      expect(screen.getByText('Componente do sistema do cliente')).toBeInTheDocument();
      expect(document.body).not.toHaveTextContent('segredo-do-registro');
      expect(screen.queryByRole('button', { name: 'Voltar' })).not.toBeInTheDocument();
    });

    it('Tentar de novo desenha a tela outra vez quando a causa some, e o foco vai para a região', async () => {
      const user = userEvent.setup({ delay: null });
      renderBesideHost(Screen);
      await screen.findByRole('alert');

      failure.mode = 'none';
      await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

      expect(await screen.findByRole('heading', { name: 'Tela avulsa de teste' })).toBeInTheDocument();
      expect(document.activeElement).toBe(screen.getByRole('region'));
    });

    it('um erro fora do conteúdo (no roteador) também fica dentro do componente, com a mensagem', async () => {
      failure.mode = 'router';
      renderBesideHost(Screen);

      expect(await screen.findByRole('alert')).toHaveTextContent(TITLE);
      expect(screen.getByText('Componente do sistema do cliente')).toBeInTheDocument();
    });
  });
});

describe('telas sem sessão exportadas (D325)', () => {
  const signedOut = [
    ['SignIn', <moduleExports.SignIn key="in" apiUrl={API} onSignIn={() => undefined} />],
    ['ResetPassword', <moduleExports.ResetPassword key="reset" apiUrl={API} token="t" onSave={() => undefined} />],
  ] as const;

  describe.each(signedOut)('<%s>', (_name, screenElement) => {
    it('um erro mostra a mensagem sem o texto do erro, o sistema do cliente continua, e Tentar de novo desenha outra vez', async () => {
      const user = userEvent.setup({ delay: null });
      render(
        <>
          <p>Componente do sistema do cliente</p>
          {screenElement}
        </>,
      );

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(TITLE);
      expect(alert).toHaveTextContent('Tente de novo. Se o erro continuar, fale com o suporte.');
      expect(screen.getByText('Componente do sistema do cliente')).toBeInTheDocument();
      expect(document.body).not.toHaveTextContent('segredo-do-registro');

      failure.mode = 'none';
      await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
      expect(await screen.findByRole('heading', { name: 'Tela avulsa de teste' })).toBeInTheDocument();
    });
  });
});

describe('telas avulsas dentro da página do hospedeiro: o Tentar de novo não toca nela', () => {
  const hosts = [
    ['main', (children: ReactNode) => <main data-testid="host">{children}</main>],
    ['section com aria-label', (children: ReactNode) => <section data-testid="host" aria-label="Página do cliente">{children}</section>],
  ] as const;

  describe.each(hosts)('dentro de um %s', (_name, wrap) => {
    it.each(['content', 'router'] as const)('erro (%s): depois do Tentar de novo, o hospedeiro não ganha atributo nem foco', async (mode) => {
      const [, Screen] = standaloneScreens[0]!;
      failure.mode = mode;
      const user = userEvent.setup({ delay: null });
      render(wrap(<Screen apiUrl={API} />));
      await screen.findByRole('alert');

      failure.mode = 'none';
      await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

      expect(await screen.findByRole('heading', { name: 'Tela avulsa de teste' })).toBeInTheDocument();
      const host = screen.getByTestId('host');
      expect(host).not.toHaveAttribute('tabindex');
      expect(host).not.toHaveFocus();
    });
  });
});
