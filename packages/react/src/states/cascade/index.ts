// Sub-vertical "cascade" of "states" (ADR 0081): the cascade simulation (E9-29). The dialog **Simular cascata** (the starting
// execution, the value before it and, per key, the key) and the screen of a simulation (`/states/:id/cascades/:cascadeId`):
// the progress, the steps, **Ver registros** and the result, whose **Ajustar valor** opens the modal of `adjustment/` already
// filled in. `detail` opens the dialog and draws the screen.
export { CascadeDialog } from './CascadeDialog';
export type { CascadeDialogProps } from './CascadeDialog';
export { CascadeSimulationView } from './CascadeSimulationView';
export type { CascadeSimulationViewProps } from './CascadeSimulationView';
export { useSimulateCascade } from './queries';
export type { CascadeSimulationBody } from './queries';
