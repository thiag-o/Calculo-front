// Sub-vertical "properties" of the "editor" vertical (ADR 0003): the Propriedades panel, with the form of the selected item
// (workflow settings, declared inputs, output fields and Calculation; the Fonte, group, Decision Table and batch source forms
// come in by the panel's render props, from their own sub-verticals). Every change goes to the draft through
// useDraftEditor().change (ADR 0042); each problem shows beside its field, by `path`.
export { PropertiesPanel } from './PropertiesPanel';
export type { PropertiesPanelProps } from './PropertiesPanel';
export { CalculationProperties } from './CalculationProperties';
export type { CalculationPropertiesProps } from './CalculationProperties';
export { InputsProperties } from './InputsProperties';
export { OutputProperties } from './OutputProperties';
export { WorkflowProperties } from './workflow';

// The pieces the other block forms reuse (the Decision Table's, F54): the frame with the read-only reason, the fields bound
// to the definition, the policy selects with "Herdar do workflow", the segmented control and the problem paths.
export {
  PropertiesFrame,
  CommitTextField,
  PathSelect,
  RoundingModeField,
  ErrorPolicyField,
  SegmentedControl,
  useFocusOnSelection,
  useFieldsState,
  parseScale,
} from './fields';
export type { PropertiesFrameProps, PropertiesCategory, CommitTextFieldProps, PathSelectProps, SegmentedControlProps, SegmentedOption } from './fields';
export { analyzedNodePath, problemsAt, otherProblems, problemText } from './problemPaths';
export {
  INHERIT_LABEL,
  ERROR_POLICY_LABELS,
  ROUNDING_MODE_LABELS,
  NAME_RULE_MESSAGE,
  NAME_TOOLTIP,
} from './labels';
export { NAME_PATTERN, NODE_NAME_MAX, DESCRIPTION_MAX, withType, replaceItem, removeItem } from './definition';
export type { DecisionTableNode, DefinitionNode, GroupNode, SourceBlockNode, StateBlockNode } from './definition';

// The pieces the Estado block form reuses (E9-22, F158): who is who in a list (ADR 0044), the messages of the names and of
// the places, the accessible name of a repeated control, the problems of the items still on screen and the list icons.
export { itemKey, indexOfItem } from './itemIdentity';
export { SCALE_RULE_MESSAGE, DUPLICATE_VARIABLE_MESSAGE, duplicateWarning, scopedName } from './labels';
export { isUnder, ofPresentItems } from './problemPaths';
export { InfoIcon, PlusIcon, TrashIcon } from './icons';
