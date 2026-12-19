// Vertical "editor" (ADR 0003).
// Workflow editor (React Flow): canvas, layers, properties, blocks, groups and Decision Table.
// This file is the vertical's public interface; the rest of the folder is private.

// The editor screen: layout, canvas, layers, properties (batch source, Fonte, group, Calculation, Decision Table), the grid and the
// Problemas, Prévia and Calcular tabs.
export { Editor } from './Editor';
export type { EditorProps } from './Editor';

// The note of a change the editor could not save on close, for the screens that follow it (F74).
export { UnsavedChangesNotice } from './draft';
export type { UnsavedChangesNoticeProps } from './draft';

// The trace of one record (the result of "Calcular"), for the trace drawer of the execution panel (E6-16, F102): the
// module passes it to `ExecutionPanel` by `renderRecordTrace` (executions never imports the editor, ADR 0062).
export { UnitRunResult, type UnitRunResultProps } from './unit-run/UnitRunResult';

// "Calcular" on a version (E10-31, F181): the screen of the version gets it by `renderUnitRun` (workflows never imports the editor, ADR 0062).
export { VersionUnitRun, type VersionUnitRunProps } from './unit-run/VersionUnitRun';

// The canvas of the "Depurar" screen (E11-22, F195): the frozen definition in read-only with the values of a stored record.
// `executions/debug` gets it by `renderRecordCanvas` from the module (executions never imports the editor, ADR 0062).
export { RecordCanvas, type RecordCanvasProps } from './canvas/run-values/RecordCanvas';

// How the editor goes to a component (**Abrir componente**, E12-25 and E12-32): the module wraps the editor in this provider with
// its own navigation (the screen of a version, the editor of the function); without it the editor has no **Abrir componente**.
// `ComponentSimulationProvider` (F216) gives the way to open the panel of the simulation started by **Simular com a v2**
// (`/executions/:id`); without it the notice of a new version has no **Simular com a v2** (the dialog itself is the editor's).
export { ComponentNavigationProvider, ComponentSimulationProvider } from './component-instance';
export type {
  ComponentNavigation,
  ComponentNavigationProviderProps,
  ComponentSimulation,
  ComponentSimulationProviderProps,
} from './component-instance';
