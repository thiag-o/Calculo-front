// Sub-vertical "sources" of the "editor" vertical (ADR 0003; E5-16): the properties of the batch source (F63) and of the
// Source block (F64). They read the catalog (datasets and variables) through catalog/index.ts and the draft only through
// useDraftEditor (ADR 0042).

// The properties of a Source block (E5-18), for the Propriedades panel (F69).
export { SourceBlockProperties } from './source-block/SourceBlockProperties';
export type { SourceBlockPropertiesProps } from './source-block/SourceBlockProperties';
export { findSourceNode, locateNode, updateSourceNode } from './source-block/sourceNode';
export type { SourceNode, NodePlace } from './source-block/sourceNode';
// The defaults of a new Linear Fonte (the first variable as the ordering, the dataset variables as the outputs, "Gerar erro"
// in both policies), used by the canvas to include a block (ADR 0059).
export { defaultOutputs, defaultOrder, freeOutputs, toLinearMode } from './source-block/sourceNode';
// The Múltiplo (E8-18): a block in the Múltiplo mode (it needs a link; "Lista vazia", 10.000 items and "Excluir" the
// current record by default) and the list name it gets (the block id, free among the names of the workflow).
export { suggestListName, toMultipleMode } from './source-block/sourceNode';

// The filters of a source, also used by the batch source (F63): operator by the variable's type, value in the Brazilian
// pattern, ENTRE with two fields, EM with a list and the run parameters (`@`, with the list of the ones that serve).
export { FilterList, newFilter, variableOptionLabel } from './filters/FilterList';
export type { FilterListProps, FilterEntry, FilterVariable } from './filters/FilterList';
export {
  FILTER_OPERATORS,
  FILTERS_MAX,
  OPERATOR_LABELS,
  operatorsFor,
  valuesFor,
} from './filters/filterRules';
export type { FilterOperator } from './filters/filterRules';

// The "Incluir bloco Fonte" dialog of the canvas (E8-18, D49): the mode, the first link of a Filtro or a Múltiplo (only
// pairs of the same type) and the ordering of a Múltiplo; then the new Linear block in the chosen mode.
export { NewSourceLinkFields, SourceModeChoice } from './source-block/NewSourceFields';
export type { NewSourceLinkFieldsProps, SourceModeChoiceProps } from './source-block/NewSourceFields';
export { EMPTY_CHOICES, NO_PAIR_MESSAGE, NO_PAIR_RESULT_MESSAGE, linkPairs, newSourceSetup, withNewSourceSetup } from './source-block/newSource';
export type { LinkPair, NewSourceChoices, NewSourceSetup } from './source-block/newSource';
export type { SourceMode } from './source-block/sourceNode';
