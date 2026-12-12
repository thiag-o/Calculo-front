import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router';
import { NO_EXECUTION_LIST_CHOICES, type ExecutionListChoices } from '../executions';
import { onSessionDataCleared } from '../session';

/**
 * The filters of the list of executions, kept in memory (nothing in `localStorage`, ADR 0045) for the round trip to **Depurar**: the
 * list leaves the screen with the panel and with **Depurar**, which is another route of the module (full screen, a screen
 * of its own), so the filters cannot live in the component of the route. They last while the person stays in the Execuções
 * section (`ForgetExecutionChoices` clears them when the address leaves it, as the list did before) and are forgotten with the
 * session data (`onSessionDataCleared`: sign-out, 401, switch of tenant or of person). One per QueryClient.
 */
interface Store {
  choices: ExecutionListChoices;
  listeners: Set<() => void>;
}

const stores = new WeakMap<QueryClient, Store>();

function storeOf(queryClient: QueryClient): Store {
  let store = stores.get(queryClient);
  if (!store) {
    const created: Store = { choices: NO_EXECUTION_LIST_CHOICES, listeners: new Set() };
    onSessionDataCleared(queryClient, () => {
      created.choices = NO_EXECUTION_LIST_CHOICES;
      for (const listener of [...created.listeners]) listener();
    });
    stores.set(queryClient, created);
    store = created;
  }
  return store;
}

/** The kept filters of the list of executions and the way to change them, for `<ExecutionList choices onChoicesChange>`. */
export function useKeptExecutionChoices(): readonly [ExecutionListChoices, (choices: ExecutionListChoices) => void] {
  const queryClient = useQueryClient();
  const store = storeOf(queryClient);
  const subscribe = useCallback(
    (listener: () => void) => {
      store.listeners.add(listener);
      return () => {
        store.listeners.delete(listener);
      };
    },
    [store],
  );
  const choices = useSyncExternalStore(subscribe, () => store.choices);
  const change = useCallback(
    (next: ExecutionListChoices) => {
      store.choices = next;
      for (const listener of [...store.listeners]) listener();
    },
    [store],
  );
  return [choices, change];
}

/**
 * Clears the kept filters when the address is outside the section (`/<section>` or `/<section>/…`): going to another section
 * of the module starts the list over. Renders nothing; mount it once, inside the router.
 */
export function ForgetExecutionChoices({ section }: { section: string }) {
  const queryClient = useQueryClient();
  const { pathname } = useLocation();
  const inside = pathname === `/${section}` || pathname.startsWith(`/${section}/`);
  useEffect(() => {
    if (inside) return;
    const store = storeOf(queryClient);
    if (store.choices === NO_EXECUTION_LIST_CHOICES) return;
    store.choices = NO_EXECUTION_LIST_CHOICES;
    for (const listener of [...store.listeners]) listener();
  }, [inside, queryClient]);
  return null;
}
