// Sub-vertical "states" of the "editor" vertical (ADR 0003; E9-21, E9-22, ADR 0083): the Estado block of the editor. Its
// properties, the "Novo bloco de Estado" dialog and the "Novo estado" / "Editar estado" dialog, which create a state by the
// workflow's route and change it by `PUT /v1/states/{id}`. It reads and changes the draft only through useDraftEditor
// (ADR 0042), the catalog only through catalog/index.ts, and never imports the `states` vertical (E9-21).

// The properties of an Estado block, for the `stateBlock` render prop of the Propriedades panel (ADR 0059).
export { StateBlockProperties } from './StateBlockProperties';
export type { StateBlockPropertiesProps } from './StateBlockProperties';

// The "Novo bloco de Estado" dialog, for the "Estado" button of the canvas toolbar (F159): it gives the new block, which the
// canvas includes in the draft.
export { NewStateBlockDialog } from './NewStateBlockDialog';
export type { NewStateBlockDialogProps } from './NewStateBlockDialog';
export { newStateBlock, findStateNode, updateStateNode } from './stateNode';
export type { StateNode, StateOutput, StateKeyLink } from './stateNode';

// The "Novo estado" and "Editar estado" dialog and the workflow's states.
export { StateDialog } from './StateDialog';
export type { StateDialogProps } from './StateDialog';
export { useWorkflowStates, workflowStatesKey } from './queries';
export type { WorkflowState } from './queries';
