// Sub-folder "componentize" of the "component-instance" sub-vertical (E12-27): **Componentizar** a group into a function
// workflow. The button of the group's properties, the item of its menu, the dialog with the preview of the interface and the
// notice of the component without a version. The groups and the canvas import this file directly (not the sub-vertical's
// `index.ts`), because `node/` imports `groups`.
export { ComponentizeButton, useComponentizeMenu, componentizeReason } from './Componentize';
export type { ComponentizeButtonProps, ComponentizeMenu } from './Componentize';
export { ComponentizeDialog } from './ComponentizeDialog';
export type { ComponentizeDialogProps } from './ComponentizeDialog';
export { ComponentizedNotice } from './ComponentizedNotice';
export type { ComponentizedNoticeProps } from './ComponentizedNotice';
export { COMPONENTIZE_ACTION } from './messages';
