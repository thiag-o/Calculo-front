// How the notice of a new version goes to the panel of the simulation it starts (**Simular com a v2**, E12-28). The module hands
// in the destination (`/executions/:id`), like `ComponentNavigationProvider` does for the component (ADR 0104): the notice is deep
// in the properties and the editor does not know the routes. Without a provider there is no **Simular com a v2**. Without
// `executions.view` the provider still comes, with `canOpenExecution: false`: the simulation is created and the notice says so (D277).
import { createContext, useContext, type ReactNode } from 'react';

export interface ComponentSimulation {
  /** The panel of an execution (`/executions/:id`): where the simulation just created is followed. */
  openExecution: (executionId: string) => void;
  /**
   * The person can follow the execution (`executions.view`). When not, the simulation is still created, but the panel does not
   * open: the notice tells it was created, like the editor bar does for **Simular**.
   */
  canOpenExecution: boolean;
}

const SimulationContext = createContext<ComponentSimulation | null>(null);

export interface ComponentSimulationProviderProps {
  simulation: ComponentSimulation;
  children: ReactNode;
}

/** Gives the editor below it the way to open the panel of the simulation started from a component's notice. */
export function ComponentSimulationProvider({ simulation, children }: ComponentSimulationProviderProps) {
  return <SimulationContext.Provider value={simulation}>{children}</SimulationContext.Provider>;
}

/** The way to open the panel of an execution, or `null` when the module gave none (no **Simular com a v2**). */
export function useComponentSimulation(): ComponentSimulation | null {
  return useContext(SimulationContext);
}
