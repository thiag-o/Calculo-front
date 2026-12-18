// Sub-vertical "tenant-functions" of the "workflows" vertical (ADR 0003): the workflows função as components of the tenant.
// The Interface and the "Usado em" of a function (Overview), the list of components and the queries of the three, with the
// cache keys of the contract. The editor gets the list by render prop from the module (ADR 0062), never importing this.
// This folder's interface; other verticals reach it only through workflows/index.ts.
export { FunctionInterface } from './FunctionInterface';
export type { FunctionInterfaceProps } from './FunctionInterface';
export { FunctionUsages } from './FunctionUsages';
export type { FunctionUsagesProps } from './FunctionUsages';
export { ComponentList } from './ComponentList';
export type { ComponentListProps } from './ComponentList';
export {
  COMPONENTS_KEY,
  componentsKey,
  componentInterfaceKey,
  workflowUsagesKey,
  useComponents,
  useComponentInterface,
  useWorkflowUsages,
} from './queries';
export type {
  ComponentSummary,
  ComponentInterface,
  ComponentInterfaceInput,
  ComponentInterfaceOutput,
  ComponentsFilter,
  WorkflowUsage,
  WorkflowUsages,
} from './queries';
