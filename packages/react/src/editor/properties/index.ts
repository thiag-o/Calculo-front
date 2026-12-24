// Sub-vertical "properties" of the "editor" vertical (ADR 0003): the forms of the Propriedades panel (declared inputs, output
// fields and Calculation) and the pieces other sub-verticals reuse. Every change goes to the draft through
// useDraftEditor().change (ADR 0042); each problem shows beside its field, by `path`. The panel itself (PropertiesPanel.tsx),
// which puts together the forms of the other sub-verticals, is imported by its file, only by the editor screen: exporting it
// here would make a cycle with every sub-vertical that uses these pieces (ADR 0114).
export { CalculationProperties } from './CalculationProperties';
export type { CalculationPropertiesProps } from './CalculationProperties';
export { InputsProperties } from './InputsProperties';
export { OutputProperties } from './OutputProperties';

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
