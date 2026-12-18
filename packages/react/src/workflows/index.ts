// Vertical "workflows" (ADR 0003).
// Workflow list, Overview, versions, review and approval, generated description (the whole screen is <Workflows>).
// This file is the vertical's public interface; the rest of the folder is private.

// Queries and mutations of the workflows, with the cache keys of the contract (used by the editor and the Home screen).
export {
  WORKFLOWS_KEY,
  WORKFLOW_LISTS_KEY,
  workflowListKey,
  workflowKey,
  workflowDraftKey,
  useWorkflowList,
  useWorkflow,
  useCreateWorkflow,
  useUpdateWorkflow,
  useDeleteWorkflow,
} from './queries';
export type { WorkflowSummary, Workflow, NewWorkflow, WorkflowUpdate, WorkflowListFilter } from './queries';

// The list (`/workflows`) and the "Novo workflow" dialog (also opened from the Home screen).
export { WorkflowList, NewWorkflowDialog, EDIT_PERMISSION as WORKFLOWS_EDIT_PERMISSION } from './list';
export type { WorkflowListProps, NewWorkflowDialogProps } from './list';

// The Overview (`/workflows/:id`), with "Renomear" and "Remover workflow".
export { WorkflowOverview, EXECUTIONS_VIEW_PERMISSION } from './overview';
export type { WorkflowOverviewProps } from './overview';

// The Description (`/workflows/:id/description`) and the text diff, which the version screen also uses.
export { WorkflowDescription, WorkflowDiff, DiffList } from './description';
export type { WorkflowDescriptionProps, WorkflowDiffProps, DescriptionDiff, DiffChange, DescriptionTarget } from './description';

// The workflows função as components (E12-29, E12-26): the Interface and the "Usado em" of the Overview, and the list of components
// and the interface queries, for the module to hand the editor (render prop, ADR 0062).
export {
  FunctionInterface,
  FunctionUsages,
  ComponentList,
  COMPONENTS_KEY,
  componentsKey,
  componentInterfaceKey,
  workflowUsagesKey,
  useComponents,
  useComponentInterface,
  useWorkflowUsages,
} from './tenant-functions';
export type {
  FunctionInterfaceProps,
  FunctionUsagesProps,
  ComponentListProps,
  ComponentSummary,
  ComponentInterface,
  ComponentInterfaceInput,
  ComponentInterfaceOutput,
  ComponentsFilter,
  WorkflowUsage,
  WorkflowUsages,
} from './tenant-functions';

// The versions (E10-30): the list (`/workflows/:id/versions`), the screen of a version (`/workflows/:id/versions/:number`) with
// the review, the dialog "Enviar para revisão" and the badge of the state (for the editor, the Overview and Revisões), the
// queries and decisions, and the permissions.
export {
  WorkflowVersions,
  VersionScreen,
  SubmitVersionDialog,
  VersionStatusBadge,
  VERSION_STATUS_LABEL,
  versionLabel,
  VERSIONS_APPROVE,
  VERSIONS_PUBLISH,
  VERSIONS_SUBMIT,
  useApproveVersion,
  usePublishVersion,
  useReturnVersion,
  useSubmitVersion,
  useDefinitionSymbols,
  useVersionDefinition,
  useWorkflowVersion,
  useWorkflowVersions,
} from './versions';
export type {
  WorkflowVersionsProps,
  VersionScreenProps,
  VersionUnitRunProps,
  RenderVersionUnitRun,
  SubmitVersionDialogProps,
  VersionStatusBadgeProps,
  DiffTestChange,
  NewWorkflowVersion,
  VersionStatus,
  WorkflowVersion,
} from './versions';
export { workflowVersionsKey, workflowVersionListKey, workflowVersionKey, refreshAfterVersionChange } from './queries';

// The whole screen: list, Overview and editor, bound to the module routes. The module hands the editor in (see Workflows.tsx).
export { Workflows } from './Workflows';
export type { WorkflowsProps, WorkflowsLocation, WorkflowsEditorProps, WorkflowsUnsavedNoticeProps } from './Workflows';

// "Há 2 h", "ontem 03:00" (estilos.md §10), for the Home recent workflows.
export { relativeTime } from './list';
