import { QueryClientProvider } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createQueryClient, ApiProvider } from '../api';
import { FluxoRoot, type FluxoTheme } from '../design-system';
import { clearSessionData } from '../session';
import { ModuleEventContext, watchModuleEvents, type FluxoEvent } from './events';
import { EndSessionContext } from './sessionEnd';
import { EndedSession } from './ModuleStates';
import './module.css';

export interface ModuleProviderProps {
  /** API address, without `/v1`. */
  apiUrl: string;
  /** Embed token: with it, `Authorization: Bearer`; without it, the session cookie. */
  token?: string;
  /** Default: `system`. */
  theme?: FluxoTheme;
  /** Notices to the host app of what the module did (a version published…). */
  onEvent?: (event: FluxoEvent) => void;
  /** Called once per token when there is no session anymore (`401 no_session` or "Sair"). */
  onSessionExpired?: () => void;
  children: ReactNode;
}

/** Session end for a token: holds until the host app passes another token. */
interface SessionEnd {
  token: string | undefined;
}

/**
 * Everything a module screen needs to work, mounted once per instance: the root (tokens, theme and
 * portals), the API client (cookie or token), its own QueryClient and the session end. Used by
 * `<FluxoCalculo>` and by the standalone screens (`<Home>`, `<Admin>`, `<Audit>`). Internal to the package.
 * Without a session, shows the session-ended notice in place of the content and clears the cache (ADR 0008, 0015 and 0019).
 */
export function ModuleProvider({ apiUrl, token, theme, onEvent, onSessionExpired, children }: ModuleProviderProps) {
  const [queryClient] = useState(createQueryClient);

  const [sessionEnd, setSessionEnd] = useState<SessionEnd | null>(null);
  const ended = sessionEnd !== null && sessionEnd.token === token;

  // Latest values, without recreating `end` (and the client subscription) on every render.
  const currentToken = useRef(token);
  const notifyHostApp = useRef(onSessionExpired);
  const notifyEvent = useRef(onEvent);
  const lastSessionEnd = useRef<SessionEnd | null>(null);
  useLayoutEffect(() => {
    currentToken.current = token;
    notifyHostApp.current = onSessionExpired;
    notifyEvent.current = onEvent;
  }, [token, onSessionExpired, onEvent]);

  // What the module did that the host app wants to know (E10-35): read from the cache, so the screens need no callback for it.
  useEffect(() => watchModuleEvents(queryClient, (event) => notifyEvent.current?.(event)), [queryClient]);

  // What a screen's own action did that is not a write to the cache (**Componentizar**): the screen tells it through the context.
  const emit = useCallback((event: FluxoEvent) => notifyEvent.current?.(event), []);

  const end = useCallback(() => {
    const current = currentToken.current;
    // Several queries may get the 401 together: the host app is notified once per token.
    if (lastSessionEnd.current !== null && lastSessionEnd.current.token === current) return;
    lastSessionEnd.current = { token: current };
    setSessionEnd({ token: current });
    notifyHostApp.current?.();
  }, []);

  // Without a session, nothing of the previous user stays in the module: the cache and the memories kept outside it
  // (ADR 0008, 0015 and 0045). Runs after the content left the screen, so no mounted query fetches again (ADR 0019); the
  // screen shown meanwhile is the session-ended notice, which shows no data.
  useEffect(() => {
    if (!ended) return;
    clearSessionData(queryClient);
  }, [ended, queryClient]);

  return (
    <FluxoRoot theme={theme} className="fc-module-root">
      <ApiProvider apiUrl={apiUrl} token={token} onSessionExpired={end}>
        <QueryClientProvider client={queryClient}>
          <EndSessionContext.Provider value={end}>
            <ModuleEventContext.Provider value={emit}>{ended ? <EndedSession /> : children}</ModuleEventContext.Provider>
          </EndSessionContext.Provider>
        </QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>
  );
}
