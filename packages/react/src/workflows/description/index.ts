// Sub-vertical "description" of the "workflows" vertical (ADR 0003): the Description screen (`/workflows/:id/description`),
// the text diff and "Baixar Markdown". This folder's interface; other verticals reach it only through workflows/index.ts.
export { WorkflowDescription } from './WorkflowDescription';
export type { WorkflowDescriptionProps } from './WorkflowDescription';
export { WorkflowDiff, DiffList, NO_CHANGES_MESSAGE } from './WorkflowDiff';
export type { WorkflowDiffProps } from './WorkflowDiff';
export { descriptionKey, diffKey, useDescription, useDescriptionDiff } from './queries';
export type { Description, DescriptionDiff, DiffChange, DescriptionTarget } from './queries';
