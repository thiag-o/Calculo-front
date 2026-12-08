// Sub-vertical "versions" of the "workflows" vertical (ADR 0003): the list of versions (`/workflows/:id/versions`), the screen
// of a version (`/workflows/:id/versions/:number`) with **Aprovar**, **Devolver** and **Publicar versão**, the dialog
// **Enviar para revisão** and the badge of the state. This folder's interface; other verticals reach it only through
// workflows/index.ts.
export { WorkflowVersions } from './WorkflowVersions';
export type { WorkflowVersionsProps } from './WorkflowVersions';
export { VersionScreen } from './VersionScreen';
export type { VersionScreenProps, VersionUnitRunProps, RenderVersionUnitRun } from './VersionScreen';
export { SubmitVersionDialog } from './SubmitVersionDialog';
export type { SubmitVersionDialogProps } from './SubmitVersionDialog';
export { VersionStatusBadge } from './VersionStatusBadge';
export type { VersionStatusBadgeProps } from './VersionStatusBadge';
export { STATUS_LABEL as VERSION_STATUS_LABEL, versionLabel } from './messages';
export {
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
} from './queries';
export type { DiffTestChange, NewWorkflowVersion, VersionStatus, WorkflowVersion } from './queries';
