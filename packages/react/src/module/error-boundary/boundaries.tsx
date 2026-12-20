import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Button, FluxoRoot, ScreenError, type FluxoTheme } from '../../design-system';
import { discardClosedScreens } from './discardClosedScreens';
import { ErrorBoundary } from './ErrorBoundary';
import { useInFullScreen } from './fullScreen';

const TITLE = 'Não foi possível mostrar esta tela.';
const DESCRIPTION = 'Tente de novo. Se o erro continuar, fale com o suporte.';

function Failure({ retry, back }: { retry: (origin: Element) => void; back?: () => void }) {
  return (
    <ScreenError
      title={TITLE}
      actions={
        <>
          <Button size="small" onClick={(event) => retry(event.currentTarget)}>
            Tentar de novo
          </Button>
          {back ? (
            <Button size="small" variant="ghost" onClick={back}>
              Voltar
            </Button>
          ) : null}
        </>
      }
    >
      {DESCRIPTION}
    </ScreenError>
  );
}

export interface ScreenBoundaryProps {
  children: ReactNode;
  /**
   * Where the back arrow of the screen's own bar goes (the editor, **Depurar**). The message gets a **Voltar** that does the same, but only
   * in a screen that takes the whole module: with a menu or tabs around, there is no need for it.
   */
  back?: () => void;
}

/**
 * Around a screen's content, inside the router and the providers: an error on the screen takes its place with the message, and what is
 * around it (the menu, the tabs, the host app page) stays. The path is the reset key: going to another screen leaves the error.
 * **Tentar de novo** forgets the answers kept for the screens that are closed, so the screen reads everything again (the session,
 * the tenant and what an open screen reads stay), and then draws it again. The editor's save still on the way is waited for by
 * the editor's own read of the draft, which is how it opens: the screen that comes back never reads the revision before it.
 */
export function ScreenBoundary({ children, back }: ScreenBoundaryProps) {
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const fullScreen = useInFullScreen();
  return (
    <ErrorBoundary
      resetKey={pathname}
      fallback={(retry) => {
        const failure = (
          <Failure
            retry={(origin) => {
              discardClosedScreens(queryClient);
              retry(origin);
            }}
            back={fullScreen ? back : undefined}
          />
        );
        // A screen that takes the whole module has no page frame around it: the message brings the margins.
        return fullScreen ? <div className="fc-module-page">{failure}</div> : failure;
      }}
    >
      {children}
    </ErrorBoundary>
  );
}

/**
 * Around the whole module, outside its providers: an error out of the content area (menu, tabs, session) never reaches the host app.
 * The providers are not there to give the root, so the message brings its own (tokens and theme). **Tentar de novo** mounts the
 * providers again, with a new cache: there is none to discard, and the session is read again.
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
