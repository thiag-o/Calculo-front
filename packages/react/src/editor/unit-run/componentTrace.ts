// What the trace of a component instance (`component` node, epic 12, E12-30) needs besides the node itself: the title of its
// section, the label of the path of an error and what the version that ran says about the blocks inside it (their names and the
// type of each value). Pure: the section is drawn by `UnitRunResult`.
import type { Schemas } from '../../api';
import { allNodes, variableTypes } from '../values';
import type { WorkflowDefinition } from '../draft';

type DataType = Schemas['DataType'];
export type ComponentTraceNode = Schemas['TraceComponentNode'];
/** The versions of the components the execution froze, by the path of the instance (`grp_pontuacao`, `grp_pontuacao/bonus`). */
export type FrozenComponents = Readonly<Record<string, Schemas['ExecutionComponent']>>;

/** The separator of the ids of the instances in the key of `FrozenComponents`. */
const KEY_SEPARATOR = '/';

/** The key of an instance in `FrozenComponents`: the ids of the instances from the root, separated by `/`. */
export function componentKey(path: readonly string[]): string {
  return path.join(KEY_SEPARATOR);
}

/** "Pontuação da campanha · v1": the function that ran and its version. */
export function componentTitle(component: ComponentTraceNode['component']): string {
  return `${component.workflow_name} · v${component.version}`;
}

/**
 * Where an error happened inside a component, as "Pontuação › calc_pontos": the name of the instance in the workflow, then the
 * ids of the blocks down to the one that failed (a block of another workflow has no name here). A path with only the instance is
 * its name.
 */
export function pathLabel(path: readonly string[], instanceName: string): string {
  return [instanceName, ...path.slice(1)].join(' › ');
}

/** What the version that ran says about the blocks inside the component. */
export interface ComponentInfo {
  /** The name of each block of the version, by id. */
  names: ReadonlyMap<string, string>;
  /** The type of each linear variable of the version (the frozen ones and what the definition declares). */
  types: ReadonlyMap<string, DataType>;
  /** The type of each output field of the version, by field name. */
  outputTypes: ReadonlyMap<string, DataType | undefined>;
}

/** The names and types of the version `definition` (read by the API at the version, or frozen with the execution). */
export function componentInfo(definition: WorkflowDefinition, frozenTypes: Schemas['VariableTypes'] | null): ComponentInfo {
  const types = new Map<string, DataType>();
  // A name with a dot is a field of a list (`lista.campo`): only the linear ones type a value here.
  for (const [name, { type }] of Object.entries(frozenTypes ?? {})) if (!name.includes('.')) types.set(name, type);
  for (const [name, type] of variableTypes(definition)) types.set(name, type);
  return {
    names: new Map(allNodes(definition).map((node) => [node.id, node.name])),
    types,
    outputTypes: new Map(definition.root.output.fields.map((field) => [field.name, types.get(field.variable)])),
  };
}

/**
 * The type of each variable read inside a component, by the qualified name the record's inputs carry
 * (`grp_pontuacao.fator`; nested, `grp_pontuacao.bonus.fator_bonus`), from the types frozen with the execution.
 */
export function qualifiedTypes(components: FrozenComponents | undefined): Map<string, DataType> {
  const types = new Map<string, DataType>();
  for (const [key, component] of Object.entries(components ?? {})) {
    const prefix = key.split(KEY_SEPARATOR).join('.');
    for (const [name, { type }] of Object.entries(component.variable_types)) if (!name.includes('.')) types.set(`${prefix}.${name}`, type);
  }
  return types;
}

/**
 * The ids of the nodes of the workflow in the trace, the ones inside groups too. A component's own nodes are not here: their ids
 * belong to the function (the record's messages name the instance, `node_id`, and the path inside it).
 */
export function tracedNodeIds(nodes: readonly Schemas['UnitRunTrace']['nodes'][number][]): Set<string> {
  const ids = new Set<string>();
  const visit = (list: readonly Schemas['UnitRunTrace']['nodes'][number][]) => {
    for (const node of list) {
      ids.add(node.node_id);
      if (node.type === 'group') visit(node.nodes);
    }
  };
  visit(nodes);
  return ids;
}
