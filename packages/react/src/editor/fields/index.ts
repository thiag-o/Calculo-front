// Sub-vertical "fields" of the "editor" vertical (ADR 0003): the pieces the forms of the Propriedades panel share — the frame
// with the read-only reason, the fields bound to the definition, the policy selects, the segmented control, the problem
// paths, the labels, who is who in a list (ADR 0044) and the list icons. It imports only `draft`, `definition` and other
// verticals, never another form, so the sub-verticals that use it make no cycle with `properties`.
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
} from './controls';
export type { PropertiesFrameProps, PropertiesCategory, CommitTextFieldProps, PathSelectProps, SegmentedControlProps, SegmentedOption } from './controls';
export { analyzedNodePath, problemsAt, otherProblems, problemText, isUnder, ofPresentItems } from './problemPaths';
export {
  INHERIT_LABEL,
  ERROR_POLICY_LABELS,
  ROUNDING_MODE_LABELS,
  NAME_RULE_MESSAGE,
  NAME_TOOLTIP,
  SCALE_RULE_MESSAGE,
  DUPLICATE_VARIABLE_MESSAGE,
  duplicateWarning,
  scopedName,
} from './labels';
export { NAME_PATTERN, NODE_NAME_MAX, DESCRIPTION_MAX, withType, replaceItem, removeItem, moveItem } from './rules';
export type {
  CalculationNode,
  DataType,
  DecisionTableNode,
  DeclaredInput,
  DefinitionNode,
  ErrorPolicy,
  GroupNode,
  InputField,
  LinearInput,
  MultipleInput,
  NodeOutput,
  OutputField,
  RoundingMode,
  SourceBlockNode,
  StateBlockNode,
  WorkflowNode,
} from './rules';
export { itemKey, indexOfItem } from './itemIdentity';
export { InfoIcon, PlusIcon, TrashIcon } from './icons';
