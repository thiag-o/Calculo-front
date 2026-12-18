// The interface a group would have as a function (E12-27), for the preview of the Componentizar dialog: the Input derived
// by the analysis (`groups`) with the type of each variable (`symbols`), and the Output of the group. Pure functions.
import { DATA_TYPE_LABELS } from '../../../catalog';
import type { DraftSymbol, GroupInterface } from '../../draft';
import type { GroupNode } from '../../definition';
import { LIST_TYPE_TEXT } from './messages';

export interface InterfaceInput {
  name: string;
  /** "texto", "decimal(2)", "lista"; empty when the analysis does not know the variable. */
  type: string;
}

export interface GroupPreview {
  inputs: InterfaceInput[];
  outputs: string[];
}

function typeText(symbol: DraftSymbol | undefined): string {
  if (!symbol) return '';
  if (symbol.cardinality === 'multiple') return LIST_TYPE_TEXT;
  if (symbol.type === null) return '';
  if (symbol.type === 'decimal') return symbol.scale === null ? 'decimal' : `decimal(${symbol.scale})`;
  return DATA_TYPE_LABELS[symbol.type].toLowerCase();
}

/** "categoria (texto)", or just the name when the type is not known. */
export function inputText(input: InterfaceInput): string {
  return input.type === '' ? input.name : `${input.name} (${input.type})`;
}

/**
 * The inputs (the derived Input, in the order of the analysis: alphabetical) and the outputs of the group. A variable
 * read from outside is declared outside the group, so a symbol of the same name made inside it is not the one.
 */
export function groupPreview(node: GroupNode, groups: readonly GroupInterface[], symbols: readonly DraftSymbol[]): GroupPreview {
  const entry = groups.find((candidate) => candidate.node_id === node.id);
  const names = entry?.inputs ?? [];
  const inputs = names.map((name) => {
    const named = symbols.filter((symbol) => symbol.name === name);
    return { name, type: typeText(named.find((symbol) => symbol.group_id !== node.id) ?? named[0]) };
  });
  return { inputs, outputs: [...(entry?.outputs ?? node.outputs)] };
}

/** A qualified name the tests use after the componentization ("grp_pontuacao.fator"): the group's id and its first input. */
export function qualifiedExample(node: GroupNode, preview: GroupPreview): string | null {
  const first = preview.inputs[0];
  return first ? `${node.id}.${first.name}` : null;
}
