// Pure reads and edits of the dependencies in the definition (E13-1): the alias that names a dependency, who uses it, and the
// rename that follows the alias into every source. Part of the leaf "definition": it knows no screen and no state.
import type { CompleteDefinition } from '../draft';
import { allNodes, type DefinitionNode } from './nodes';

/** A workflow whose result this one uses, in the numbered version: `dependencies[n]` of the definition. */
export type DependencyDeclaration = CompleteDefinition['dependencies'][number];

/** How many dependencies a workflow declares (E13-8). */
export const DEPENDENCIES_MAX = 10;
/** The alias follows the rule of a node name, with up to 59 characters (C1). */
export const ALIAS_MAX = 59;
export const ALIAS_PATTERN = /^[a-z][a-z0-9_]{0,58}$/;

/** The alias a dependency gets when the person has not named it: nothing else in a workflow's names looks like it. */
const FALLBACK_ALIAS = 'origem';

/**
 * The alias suggested for a workflow of origin (E13-42): the first word of its name, in lowercase and without accents, made of
 * the letters, digits and `_` an alias takes, and free among `taken` (a number is added when it is not).
 */
export function suggestAlias(workflowName: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const word = workflowName.trim().split(/\s+/)[0] ?? '';
  const plain = word
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .replace(/^[^a-z]+/, '');
  const base = (plain || FALLBACK_ALIAS).slice(0, ALIAS_MAX);
  if (!used.has(base)) return base;
  for (let number = 2; ; number += 1) {
    const suffix = `_${number}`;
    const candidate = `${base.slice(0, ALIAS_MAX - suffix.length)}${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
}

/** A part of the workflow that reads the result of a dependency: a Fonte block (by id) or the batch source (`id: null`). */
export interface DependencyUser {
  id: string | null;
  /** What the person calls it: the block name (or its id when it has none) and "Fonte do lote" for the batch source. */
  name: string;
}

export const BATCH_SOURCE_USER_NAME = 'Fonte do lote';

/** Who reads the result of the dependency `alias`: the batch source first, then each Fonte block, in groups too, in order. */
export function dependencyUsers(definition: CompleteDefinition, alias: string): DependencyUser[] {
  const users: DependencyUser[] = [];
  if (definition.root.batch_source?.dependency === alias) users.push({ id: null, name: BATCH_SOURCE_USER_NAME });
  for (const node of allNodes(definition)) {
    if (node.type === 'source' && node.dependency === alias) users.push({ id: node.id, name: node.name || node.id });
  }
  return users;
}

function renameInNodes(nodes: readonly DefinitionNode[], from: string, to: string): readonly DefinitionNode[] {
  let changed = false;
  const next = nodes.map((node): DefinitionNode => {
    if (node.type === 'source' && node.dependency === from) {
      changed = true;
      return { ...node, dependency: to };
    }
    if (node.type === 'group') {
      const inside = renameInNodes(node.nodes, from, to);
      if (inside !== node.nodes) {
        changed = true;
        return { ...node, nodes: [...inside] };
      }
    }
    return node;
  });
  return changed ? next : nodes;
}

/**
 * The definition with the `dependency` of every source that uses the alias `from` changed to `to`: the batch source and the
 * Fonte blocks at any depth. What does not use it stays the same object, and so does the whole definition when nothing does.
 * The declaration in `dependencies` is not touched: the one who renames it replaces it in the same change.
 */
export function renameDependencyInSources(definition: CompleteDefinition, from: string, to: string): CompleteDefinition {
  if (from === to) return definition;
  const source = definition.root.batch_source;
  const batchSource = source?.dependency === from ? { ...source, dependency: to } : source;
  const nodes = renameInNodes(definition.root.nodes, from, to);
  if (batchSource === source && nodes === definition.root.nodes) return definition;
  return { ...definition, root: { ...definition.root, batch_source: batchSource, nodes: [...nodes] } };
}
