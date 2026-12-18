// What the autocomplete of a test line offers at each slot, without Monaco: only the `names` of the line analysis (E10-25),
// never a name known by the front. The Monaco provider and the plain field map these items to their own lists.
import { parameterTypeLabel } from '../parameters';
import type { TestLineNames } from './queries';
import type { LineSlot } from './slots';

/**
 * The colour of the item's square (estilos.md §2.4): a linear input `source`, the list of a Múltiplo and its fields
 * `multi`, a State block `state`, an output field `output`; a parameter is not a block and has no square (D35).
 */
export type LineCategory = 'source' | 'multi' | 'state' | 'output' | 'parameter';

export interface LineCompletion {
  /** As shown and filtered: the name, or `@nome` for a parameter. */
  label: string;
  /** What goes into the line. */
  insertText: string;
  /** The type, as on the block ports (`decimal(2)`, `texto`, `lista`, `período`). */
  typeLabel: string;
  /** Where the name comes from, in words: the square colour is never the only signal (estilos.md §11). */
  originLabel: string;
  category: LineCategory;
}

/** The name of each component instance of the draft, by the instance id (`grp_pontuacao` → `Pontuação`). */
export type ComponentNames = Readonly<Record<string, string>>;

/** The path of a name read inside components, in words: `Pontuação`, or `Pontuação › Bônus` (an id the map lacks shows as it is). */
export function componentPathLabel(path: readonly string[], names: ComponentNames | undefined): string {
  return path.map((id) => names?.[id] ?? id).join(' › ');
}

/** Where an input comes from: the path of the component that reads it when there is one ("Entrada de Pontuação"). */
function inputOrigin(input: TestLineNames['inputs'][number], componentNames: ComponentNames | undefined): string {
  const base = input.cardinality === 'multiple' ? 'Entrada múltipla' : 'Entrada';
  return input.component_path && input.component_path.length > 0
    ? `${base} de ${componentPathLabel(input.component_path, componentNames)}`
    : base;
}

/** The type of a name of the line as the formula autocomplete writes it (`decimal(2)`); a list of items is `lista`. */
function typeLabel(type: TestLineNames['outputs'][number]['type'] | null, scale: number | null): string {
  return type === null ? 'lista' : parameterTypeLabel({ type, scale, list: false });
}

/** The items of `slot` from the `names` of the last analysis; `null` names (no analysis yet) offer nothing. */
export function lineCompletions(slot: LineSlot, names: TestLineNames | null, componentNames?: ComponentNames): LineCompletion[] {
  if (!names) return [];
  const parameters = names.parameters.map(
    (parameter): LineCompletion => ({
      label: `@${parameter.name}`,
      insertText: `@${parameter.name}`,
      typeLabel: parameterTypeLabel(parameter),
      originLabel: 'Parâmetro',
      category: 'parameter',
    }),
  );
  switch (slot.kind) {
    case 'parameter':
      return parameters;
    case 'output':
      return names.outputs.map((output) => ({
        label: output.name,
        insertText: output.name,
        typeLabel: typeLabel(output.type, output.scale),
        originLabel: 'Saída',
        category: 'output',
      }));
    case 'field': {
      const list = names.inputs.find((input) => input.cardinality === 'multiple' && input.name === slot.list);
      return (list?.fields ?? []).map((field) => ({
        label: field.name,
        insertText: field.name,
        typeLabel: typeLabel(field.type, field.scale),
        originLabel: `Campo de ${list!.name}`,
        category: 'multi',
      }));
    }
    case 'input':
      return [
        ...names.inputs.map(
          (input): LineCompletion => ({
            label: input.name,
            insertText: input.name,
            typeLabel: input.cardinality === 'multiple' ? 'lista' : typeLabel(input.type, input.scale),
            originLabel: inputOrigin(input, componentNames),
            category: input.cardinality === 'multiple' ? 'multi' : 'source',
          }),
        ),
        // A State block is written by its id: the value before the record (design §12, `orcamento = 50`).
        ...names.states.map(
          (state): LineCompletion => ({
            label: state.node_id,
            insertText: state.node_id,
            typeLabel: typeLabel(state.type, state.scale),
            originLabel: state.name === state.node_id ? 'Estado' : `Estado ${state.name}`,
            category: 'state',
          }),
        ),
        ...parameters,
      ];
  }
}
