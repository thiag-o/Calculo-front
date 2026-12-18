// How the editor goes to a component (**Abrir componente**, E12-25 and E12-32). The module hands the two destinations in
// (`/workflows/:id/versions/:number` and `/workflows/:id/editor`), like every other route; the nodes, the properties and the
// notices of the editor read them from here, so no panel needs a prop for it. Without a provider there is no **Abrir componente**.
import { createContext, useContext, type ReactNode } from 'react';

export interface ComponentNavigation {
  /** The screen of a version of the function (`/workflows/:id/versions/:number`). */
  openVersion: (workflowId: string, version: number) => void;
  /** The editor of the function (`/workflows/:id/editor`): where an instance without a version goes. */
  openEditor: (workflowId: string) => void;
}

/** What an instance points to: the function workflow and the pinned version (`null` until one is chosen). */
export interface ComponentTarget {
  workflow_id: string;
  version: number | null;
}

const NavigationContext = createContext<ComponentNavigation | null>(null);

export interface ComponentNavigationProviderProps {
  navigation: ComponentNavigation;
  children: ReactNode;
}

/** Gives the editor below it the way to open a component. */
export function ComponentNavigationProvider({ navigation, children }: ComponentNavigationProviderProps) {
  return <NavigationContext.Provider value={navigation}>{children}</NavigationContext.Provider>;
}

/** The way to open a component, or `null` when the module gave none (the standalone editor). */
export function useComponentNavigation(): ComponentNavigation | null {
  return useContext(NavigationContext);
}

/**
 * **Abrir componente**: with a pinned version, the screen of that version; without one, the editor of the function (where
 * the person publishes it, so a version can be chosen).
 */
export function openComponent(navigation: ComponentNavigation, target: ComponentTarget): void {
  if (target.version === null) navigation.openEditor(target.workflow_id);
  else navigation.openVersion(target.workflow_id, target.version);
}
