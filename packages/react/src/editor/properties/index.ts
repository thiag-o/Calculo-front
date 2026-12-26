// Sub-vertical "properties" of the "editor" vertical (ADR 0003): the forms of the Propriedades panel (declared inputs, output
// fields and Calculation). The pieces the forms share are in `../fields`. Every change goes to the draft through
// useDraftEditor().change (ADR 0042); each problem shows beside its field, by `path`. The panel itself (PropertiesPanel.tsx),
// which puts together the forms of the other sub-verticals, is imported by its file, only by the editor screen: exporting it
// here would bring every sub-vertical into whoever imports these forms (ADR 0114).
export { CalculationProperties } from './CalculationProperties';
export type { CalculationPropertiesProps } from './CalculationProperties';
export { InputsProperties } from './InputsProperties';
export { OutputProperties } from './OutputProperties';

