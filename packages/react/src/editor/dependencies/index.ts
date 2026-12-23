// Sub-vertical "dependencies" of the "editor" vertical (ADR 0003; E13-40 to E13-42): the Dependências section of the workflow
// panel (properties/workflow), with "Adicionar dependência", and the reads of the workflows of origin and of their results.
// It reads and changes the draft only through useDraftEditor (ADR 0042) and uses the fields of properties/index.ts (ADR 0047).
export { DependenciesSection } from './DependenciesSection';
export { useOriginWorkflows, useResultInterface } from './queries';
export type { OriginWorkflow, ResultInterface } from './queries';
