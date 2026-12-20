import { Navigate, Route, Routes } from 'react-router';
import type { FluxoTheme } from '../design-system';
import { useSession, type Session } from '../session';
import { ShellLayout } from './shell/ShellLayout';
import { ModuleLoading, ModuleError, NoScreens } from './ModuleStates';
import { EmbeddedLayout } from './embedded/EmbeddedLayout';
import { FullScreen } from './FullScreen';
import type { FluxoEvent } from './events';
import { FullScreenMark, ModuleBoundary, ScreenBoundary } from './error-boundary';
import { ModuleProvider } from './ModuleProvider';
import { ModuleRouter, type FluxoNavigation } from './router/ModuleRouter';
import { ForgetExecutionChoices } from './executionChoices';
import { EXECUTIONS_PATH, groupBySection, initialScreen, SCREENS, allowedScreens, type ScreenDefinition, type FluxoScreen } from './screens';

export type { FluxoEvent };

export interface FluxoCalculoProps {
  /** API address, without `/v1`. */
  apiUrl: string;
  /**
   * Embed token, requested by the host app backend. With it, the module calls the API with `Authorization:
   * Bearer` and uses the embedded layout (tabs, no sidebar). Without it, it uses the session cookie (shell app).
   */
  token?: string;
  /** Screen the module opens on. Default: `home`. In `url` mode, the current URL takes precedence. */
  screen?: FluxoScreen;
  /** Default: `system`. */
  theme?: FluxoTheme;
  /** `url` (shell) or `memory`, which does not touch the host app URL. Default: `memory` with `token`, `url` without. */
  navigation?: FluxoNavigation;
  /** Notices to the host app of what the module did, for information only (see `FluxoEvent`: `version_published`, `reprocessing_confirmed`). */
  onEvent?: (event: FluxoEvent) => void;
  /**
   * The search of Ctrl K (⌘K on the Mac) when embedded (with `token`). Off by default, so the module does not take the shortcut the
   * host app may already use; on, the shortcut and a **Buscar** button on the tab row open the search. In the shell the search is
   * always on, so the prop does nothing there.
   */
  commandPalette?: boolean;
  /**
   * Called when there is no session anymore: the API answered `401 no_session` (expired, revoked, token expired) or
   * the person signed out. In the shell, it is time to go back to sign-in; embedded, to renew the token.
   */
  onSessionExpired?: () => void;
}

/**
 * The whole Fluxo de Cálculo (design.md §3 and §15): module root (tokens and theme), API client, own QueryClient
 * and the router (`url` or `memory`). In the shell, sidebar with the tenant selector; embedded, tabs.
 */
export function FluxoCalculo(props: FluxoCalculoProps) {
  return <FluxoModule {...props} screens={SCREENS} />;
}

export interface FluxoModuleProps extends Omit<FluxoCalculoProps, 'screen'> {
  /** The module screens, in menu order. `<FluxoCalculo>` passes the product ones; tests pass others. */
  screens: readonly ScreenDefinition[];
  /** The `id` of the initial screen, among the `screens`, or of a section (opens its first screen). */
  screen?: string;
}

/**
 * The module with the given screens: the internal provider (root, API, cache and session end) and, inside it, the
 * router and the mode layout (shell or embedded). Two error boundaries: one around everything (an error never reaches the
 * host app) and one around the content of each screen (the menu stays).
 */
export function FluxoModule({ apiUrl, token, screen, theme, navigation, onEvent, onSessionExpired, commandPalette, screens }: FluxoModuleProps) {
  const embedded = token !== undefined;
  const navigationMode: FluxoNavigation = navigation ?? (embedded ? 'memory' : 'url');
  return (
    <ModuleBoundary theme={theme}>
      <ModuleProvider apiUrl={apiUrl} token={token} theme={theme} onEvent={onEvent} onSessionExpired={onSessionExpired}>
        <ModuleContent embedded={embedded} navigation={navigationMode} screen={screen} screens={screens} commandPalette={commandPalette === true} />
      </ModuleProvider>
    </ModuleBoundary>
  );
}

interface ModuleContentProps {
  embedded: boolean;
  navigation: FluxoNavigation;
  screen: string | undefined;
  screens: readonly ScreenDefinition[];
  commandPalette: boolean;
}

/** Waits for the session; with it, mounts the router and the mode layout (shell or embedded). */
function ModuleContent({ embedded, navigation, screen, screens, commandPalette }: ModuleContentProps) {
  const session = useSession();

  // With a session in the cache, an error on a new fetch does not take the module down; without it, shows the fetch state.
  if (!session.data) {
    if (session.isError) {
      return <ModuleError error={session.error} retrying={session.isFetching} onRetry={() => void session.refetch()} />;
    }
    return <ModuleLoading />;
  }

  const visible = allowedScreens(screens, session.hasPermission);
  const initial = initialScreen(visible, screen);
  if (!initial) return <NoScreens />;

  return (
    <ModuleRouter navigation={navigation} initialPath={`/${initial.path}`}>
      <ModuleRoutes embedded={embedded} session={session.data} screens={visible} initial={initial} commandPalette={commandPalette} />
    </ModuleRouter>
  );
}

interface ModuleRoutesProps {
  embedded: boolean;
  session: Session;
  screens: readonly ScreenDefinition[];
  initial: ScreenDefinition;
  commandPalette: boolean;
}

/**
 * One route per allowed screen, and one per section, which opens its first allowed screen. A route without permission or
 * unknown (including after switching tenant) goes back to the initial screen.
 */
function ModuleRoutes({ embedded, session, screens, initial, commandPalette }: ModuleRoutesProps) {
  const toInitial = <Navigate to={`/${initial.path}`} replace />;
  const { sections } = groupBySection(screens);
  return (
    <>
      <ForgetExecutionChoices section={EXECUTIONS_PATH} />
      <Routes>
        <Route element={embedded ? <EmbeddedLayout screens={screens} commandPalette={commandPalette} /> : <ShellLayout session={session} screens={screens} />}>
          <Route index element={toInitial} />
          {screens.map((definition) => (
            <Route
              key={definition.id}
              path={definition.nested ? `${definition.path}/*` : definition.path}
              element={<ScreenBoundary>{definition.content}</ScreenBoundary>}
            />
          ))}
          {sections.map((group) => (
            <Route
              key={`section-${group.section}`}
              path={group.path}
              element={<Navigate to={`/${group.screens[0]?.path ?? initial.path}`} replace />}
            />
          ))}
          <Route path="*" element={toInitial} />
        </Route>
        {/* Full-screen routes (the editor): siblings of the layout, so they have neither the sidebar nor the tabs. */}
        {screens.map((definition) =>
          definition.fullScreenPath ? (
            <Route
              key={`full-${definition.id}`}
              path={definition.fullScreenPath}
              element={<FullScreen embedded={embedded}>
                <FullScreenMark>
                  <ScreenBoundary>{definition.content}</ScreenBoundary>
                </FullScreenMark>
              </FullScreen>}
            />
          ) : null,
        )}
      </Routes>
    </>
  );
}
