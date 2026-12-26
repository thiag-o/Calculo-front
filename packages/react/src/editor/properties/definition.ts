import { declaredVariableNames, type DefinitionNode } from '../definition';
import type { WorkflowDefinition } from '../draft';
import { replaceItem, withType } from '../fields/rules';
import type { CalculationNode, DeclaredInput, InputField, LinearInput, OutputField } from '../fields/rules';

export const INPUTS_MAX = 100;
export const INPUT_FIELDS_MAX = 50;

// Reads of the definition shared with the other sub-verticals live in `../definition`; re-exported for the forms here.
export { allNodes, locateNode, variableNameCounts } from '../definition';

/** The names that are variables of the workflow (E4-10): inputs, list fields, batch source variables and block outputs. */
export function variableNames(definition: WorkflowDefinition): Set<string> {
  return new Set(declaredVariableNames(definition));
}

/** `prefix_1`, `prefix_2`…: the first one not in `taken`. */
export function freeName(prefix: string, taken: ReadonlySet<string>): string {
  for (let number = 1; ; number++) {
    const name = `${prefix}_${number}`;
    if (!taken.has(name)) return name;
  }
}

export function updateRoot(
  definition: WorkflowDefinition,
  update: (root: WorkflowDefinition['root']) => WorkflowDefinition['root'],
): WorkflowDefinition {
  return { ...definition, root: update(definition.root) };
}

/**
 * The definition with the Calculation `id` changed, wherever it is (also inside groups); nothing changes if it is gone
 * (e.g. removed meanwhile). What did not change stays the same object (ADR 0044).
 */
export function updateCalculation(
  definition: WorkflowDefinition,
  id: string,
  update: (node: CalculationNode) => CalculationNode,
): WorkflowDefinition {
  const inside = (nodes: readonly DefinitionNode[]): readonly DefinitionNode[] => {
    let changed = false;
    const next = nodes.map((node): DefinitionNode => {
      if (node.type === 'calculation' && node.id === id) {
        const updated = update(node);
        if (updated !== node) changed = true;
        return updated;
      }
      if (node.type === 'group') {
        const children = inside(node.nodes);
        if (children !== node.nodes) {
          changed = true;
          return { ...node, nodes: [...children] };
        }
      }
      return node;
    });
    return changed ? next : nodes;
  };
  const nodes = inside(definition.root.nodes);
  return nodes === definition.root.nodes ? definition : updateRoot(definition, (root) => ({ ...root, nodes: [...nodes] }));
}

export function updateInputs(
  definition: WorkflowDefinition,
  update: (inputs: readonly DeclaredInput[]) => readonly DeclaredInput[],
): WorkflowDefinition {
  const inputs = update(definition.root.inputs);
  if (inputs === definition.root.inputs) return definition;
  return updateRoot(definition, (root) => ({ ...root, inputs: [...inputs] }));
}

/** The definition with `input` (found by object) changed; `update` gets the current definition too. */
export function updateInput(
  definition: WorkflowDefinition,
  input: DeclaredInput,
  update: (current: DeclaredInput, definition: WorkflowDefinition) => DeclaredInput,
): WorkflowDefinition {
  return updateInputs(definition, (inputs) => replaceItem(inputs, input, (current) => update(current, definition)));
}

/** The fields of the Múltiplo `input` changed (nothing changes if it is no longer a Múltiplo). */
export function updateInputFields(
  definition: WorkflowDefinition,
  input: DeclaredInput,
  update: (fields: readonly InputField[], definition: WorkflowDefinition) => readonly InputField[],
): WorkflowDefinition {
  return updateInput(definition, input, (current) => {
    if (current.cardinality !== 'multiple') return current;
    const fields = update(current.fields, definition);
    return fields === current.fields ? current : { ...current, fields: [...fields] };
  });
}

export function updateOutputFields(
  definition: WorkflowDefinition,
  update: (fields: readonly OutputField[]) => readonly OutputField[],
): WorkflowDefinition {
  const fields = update(definition.root.output.fields);
  if (fields === definition.root.output.fields) return definition;
  return updateRoot(definition, (root) => ({ ...root, output: { ...root.output, fields: [...fields] } }));
}

/**
 * The input as Linear or Múltiplo. A Múltiplo needs at least one field (E4-12): the linear one becomes its first field,
 * with a free name and the same type; back to Linear, the input takes the type of the first field.
 */
export function withCardinality(definition: WorkflowDefinition, input: DeclaredInput, cardinality: DeclaredInput['cardinality']): DeclaredInput {
  if (input.cardinality === cardinality) return input;
  const defaultScale = definition.settings.rounding.scale;
  if (input.cardinality === 'linear') {
    const name = freeName('campo', variableNames(definition));
    const field = withType<InputField>({ name, type: input.type, scale: input.scale ?? null }, input.type, defaultScale);
    return { name: input.name, cardinality: 'multiple', fields: [field] };
  }
  const first = input.fields[0];
  const type = first?.type ?? 'decimal';
  return withType<LinearInput>({ name: input.name, cardinality: 'linear', type, scale: first?.scale ?? null }, type, defaultScale);
}

/** A new linear `decimal` input, with a free name and the workflow's places. */
export function newInput(definition: WorkflowDefinition): LinearInput {
  return {
    name: freeName('entrada', variableNames(definition)),
    cardinality: 'linear',
    type: 'decimal',
    scale: definition.settings.rounding.scale,
  };
}

/** A new `decimal` field of a Múltiplo, with a free name and the workflow's places. */
export function newInputField(definition: WorkflowDefinition): InputField {
  return { name: freeName('campo', variableNames(definition)), type: 'decimal', scale: definition.settings.rounding.scale };
}

/**
 * A new output field for `variable`: named after it, or `variable_2`, `variable_3`… when that name is already a field of
 * the output.
 */
export function newOutputField(fields: readonly OutputField[], variable: string): OutputField {
  const taken = new Set(fields.map((field) => field.name));
  if (!taken.has(variable)) return { name: variable, variable };
  for (let number = 2; ; number++) {
    const name = `${variable}_${number}`.slice(0, 63);
    if (!taken.has(name)) return { name, variable };
  }
}
