import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Button, FluxoRoot, ScreenError, type FluxoTheme } from '../../design-system';
import { ErrorBoundary } from './ErrorBoundary';

const TITLE = 'Não foi possível mostrar esta tela.';
const DESCRIPTION = 'Tente de novo. Se o erro continuar, fale com o suporte.';

function Failure({ retry }: { retry: () => void }) {
  return (
    <ScreenError
      title={TITLE}
      actions={
        <Button size="small" onClick={retry}>
          Tentar de novo
        </Button>
      }
    >
      {DESCRIPTION}
    </ScreenError>
  );
}

/**
 * Around the content of a route: an error on the screen takes its place with the message, and the menu (or the tabs) stays. It sits
 * inside the router, and the path is the reset key: going to another screen leaves the error.
 */
export function ScreenBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary resetKey={pathname} fallback={(retry) => <Failure retry={retry} />}>
      {children}
    </ErrorBoundary>
  );
}

/**
 * Around the whole module, outside its providers: an error out of the content area (menu, tabs, session) never reaches the host app.
 * The providers are not there to give the root, so the message brings its own (tokens and theme).
 */
export function ModuleBoundary({ theme, children }: { theme: FluxoTheme | undefined; children: ReactNode }) {
  return (
    <ErrorBoundary
      fallback={(retry) => (
        <FluxoRoot theme={theme} className="fc-module-root">
          <div className="fc-module-page">
            <Failure retry={retry} />
          </div>
        </FluxoRoot>
      )}
    >
      {children}
    </ErrorBoundary>
  );
}
