// Vertical "formula" (ADR 0003).
// Formula editor (Monaco, loaded on demand) and the formula language.
// This file is the vertical's public interface; the rest of the folder is private.
export { FormulaEditor } from './FormulaEditor';
export type { FormulaEditorProps } from './FormulaEditor';
export { useFormulaLanguage, FORMULA_LANGUAGE_KEY } from './queries';
export type { FormulaContext, FormulaFunction, FormulaLanguage, FormulaSymbol, StateSymbolScope, WorkflowParameter, WorkflowProblem } from './queries';
// The field of a State block a formula is in (E9-23): only there the names of the state value are offered.
export type { StateFormulaField } from './completions';
// The run parameters as `@nome` (E6-18), also read by the filter values (editor/sources/filters): the references each
// parameter offers (a period by `.inicio` and `.fim`), the reading of a written one, and the autocomplete list of a text field.
export { PERIOD_PARTS, findParameter, parameterReferences, parameterTypeLabel, readParameterReference } from './parameters';
export type { ParameterReading, ParameterReference, PeriodPart } from './parameters';
// The Monaco theme of the formula fields, made from the tokens around a host element: one for the whole vertical.
export { applyTheme } from './MonacoField';
export { SuggestionList, suggestionId, useSuggestionKeys } from './SuggestionList';
// The test line editor (E10-25): the formula editor in the "test line" mode, analyzed by `POST …/test-cases/line-analysis`.
export { TestLineEditor } from './test-line/TestLineEditor';
export type { TestLineEditorProps } from './test-line/TestLineEditor';
export type { SuggestionItem, SuggestionListProps } from './SuggestionList';
