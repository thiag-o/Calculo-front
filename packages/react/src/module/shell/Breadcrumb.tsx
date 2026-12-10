import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { Fragment, useCallback, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Menu } from '../../design-system';
import { executionKey, type Execution } from '../../executions';
import { stateKey, type State } from '../../states';
import { workflowKey, type Workflow } from '../../workflows';
import type { ScreenDefinition } from '../screens';
import { breadcrumbFor, crumbIds, middleCut, type Crumb } from './breadcrumbPath';
import './breadcrumb.css';

/**
 * Data of a query already in the cache, without asking the API (the path only shows names the screens already read, E11-25).
 * Follows the cache, so a name that arrives later shows up.
 */
function useCachedData<T>(key: QueryKey | null): T | undefined {
  const queryClient = useQueryClient();
  const subscribe = useCallback((notify: () => void) => queryClient.getQueryCache().subscribe(notify), [queryClient]);
  return useSyncExternalStore(subscribe, () => (key === null ? undefined : queryClient.getQueryData<T>(key)));
}

/** The levels of the open route, with the names in the cache. */
export function useBreadcrumb(screens: readonly ScreenDefinition[]): Crumb[] {
  const { pathname } = useLocation();
  const ids = crumbIds(pathname);
  const execution = useCachedData<Execution>(ids.executionId ? executionKey(ids.executionId) : null);
  const workflowId = ids.workflowId ?? execution?.workflow_id;
  const workflow = useCachedData<Workflow>(workflowId ? workflowKey(workflowId) : null);
  const state = useCachedData<State>(ids.stateId ? stateKey(ids.stateId) : null);
  const screenLabels = new Map(screens.map((screen) => [screen.id, screen.label]));
  return breadcrumbFor(pathname, {
    screenLabels,
    workflowName: (id) => (workflow && id === workflowId ? workflow.name : undefined),
    execution: (id) => (execution && id === ids.executionId ? execution : undefined),
    stateName: (id) => (state && id === ids.stateId ? state.name : undefined),
  });
}

export interface BreadcrumbProps {
  crumbs: readonly Crumb[];
  /** The module is narrow (estilos.md §15): the middle levels are cut behind "…". */
  narrow: boolean;
  className?: string;
}

/**
 * The path of the content bar (E11-25, estilos.md §1.3 and §9): "Workflows / Campanha de referência — versões / Execuções /
 * 10/12 14:00". Each level is a link; the open page is the last one, without a link (`aria-current`). A long name is cut with
 * an ellipsis and keeps the whole name in the `title`; in a narrow module the middle levels go behind "…", a menu that opens
 * them. Nothing to show (no route of the path), nothing is drawn.
 */
export function Breadcrumb({ crumbs, narrow, className }: BreadcrumbProps) {
  const navigate = useNavigate();
  if (crumbs.length === 0) return null;
  const { head, hidden, tail } = middleCut(crumbs, narrow);
  const last = crumbs.length - 1;
  const items: { crumb?: Crumb; index: number }[] = [
    ...head.map((crumb, index) => ({ crumb, index })),
    ...(hidden.length > 0 ? [{ index: -1 }] : []),
    ...tail.map((crumb, index) => ({ crumb, index: crumbs.length - tail.length + index })),
  ];

  return (
    <nav aria-label="Caminho" className={['fc-breadcrumb', className].filter(Boolean).join(' ')}>
      <ol className="fc-breadcrumb-list">
        {items.map(({ crumb, index }, position) => (
          <Fragment key={crumb ? `${index}-${crumb.label}` : 'cut'}>
            {position > 0 ? (
              <li className="fc-breadcrumb-separator" aria-hidden="true">
                /
              </li>
            ) : null}
            {crumb === undefined ? (
              <li className="fc-breadcrumb-item fc-breadcrumb-cut">
                <Menu
                  align="start"
                  items={hidden.map((level) => ({
                    label: level.label,
                    onSelect: () => {
                      if (level.path !== undefined) void navigate(level.path);
                    },
                  }))}
                  trigger={
                    <button type="button" className="fc-breadcrumb-more" aria-label={`Mais ${hidden.length === 1 ? '1 nível' : `${hidden.length} níveis`} do caminho`}>
                      …
                    </button>
                  }
                />
              </li>
            ) : (
              <li className="fc-breadcrumb-item">
                {index === last || crumb.path === undefined ? (
                  crumb.dateTime !== undefined ? (
                    <time
                      className="fc-breadcrumb-current fc-breadcrumb-moment"
                      dateTime={crumb.dateTime}
                      aria-current={index === last ? 'page' : undefined}
                      title={crumb.label}
                    >
                      {crumb.label}
                    </time>
                  ) : (
                    <span className="fc-breadcrumb-current" aria-current={index === last ? 'page' : undefined} title={crumb.label}>
                      {crumb.label}
                    </span>
                  )
                ) : (
                  <Link to={crumb.path} className="fc-breadcrumb-link" title={crumb.label}>
                    {crumb.dateTime !== undefined ? (
                      <time className="fc-breadcrumb-moment" dateTime={crumb.dateTime}>
                        {crumb.label}
                      </time>
                    ) : (
                      crumb.label
                    )}
                  </Link>
                )}
              </li>
            )}
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}
