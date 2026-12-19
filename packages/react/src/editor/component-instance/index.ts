// Sub-vertical "component-instance" of the "editor" vertical (ADR 0003, E12-22): the instance of a function workflow
// inside another workflow. `node/` is its box on the canvas, collapsed and expanded (F213); the properties, Inserir
// componente, Componentizar and the notice of a new version come in their own folders (F214 to F216): `properties/` is the panel of
// the instance and `insert/` the dialog that creates one. The folder is not
// called `components` because ADR 0003 forbids a folder by type at any level. The canvas and the layers draw the instance
// from here; every edit goes to the draft through useDraftEditor().change.
export { ComponentBoxNode } from './node/ComponentBoxNode';
export type { ComponentBoxData, ComponentBoxNodeType, ComponentBoxView, ComponentPort } from './node/ComponentBoxNode';
export { ComponentReference, VersionContent } from './node/VersionContent';
export type { InnerRun, VersionContentProps } from './node/VersionContent';
export { setComponentCollapsed } from './node/actions';
export { ComponentNavigationProvider, openComponent, useComponentNavigation } from './node/navigation';
export type { ComponentNavigation, ComponentNavigationProviderProps, ComponentTarget } from './node/navigation';
export {
  COLLAPSE_ACTION as COLLAPSE_COMPONENT_ACTION,
  EXPAND_ACTION as EXPAND_COMPONENT_ACTION,
  NO_VERSION_REASON,
  NO_VERSION_TEXT,
  OPEN_COMPONENT_ACTION,
  componentLabel,
  expandedText,
  referenceText,
} from './node/messages';
export { ComponentProperties } from './properties';
export type { ComponentPropertiesProps } from './properties';
export { NewerVersionDot, ComponentSimulationProvider, useComponentSimulation } from './version-notice';
export type { ComponentSimulation, ComponentSimulationProviderProps } from './version-notice';
export { InsertComponentDialog, INSERT_COMPONENT_ACTION } from './insert';
export type { InsertComponentDialogProps } from './insert';
