import type { Schemas } from '../../api';
import { componentNamesOf } from './componentNames';

/** The first instance of the draft without a published version (`component_without_version`), and what the lack hides. */
export interface MissingVersion {
  /** The function workflow of that instance, where it is published. */
  workflowId: string;
  name: string;
  /** Every instance without a version: the names read inside them (`grp_pontuacao.fator`) are unknown to the line. */
  nodeIds: readonly string[];
  /** The declared outputs of the workflow that depend on those instances, directly or not: the line does not know them. */
  outputNames: ReadonlySet<string>;
}

export function missingVersionOf(draft: Schemas['Draft']): MissingVersion | null {
  const nodeIds = draft.problems.flatMap((problem) =>
    problem.code === 'component_without_version' && problem.node_id !== null ? [problem.node_id] : [],
  );
  const first = draft.components.find((component) => component.node_id === nodeIds[0]);
  if (!first) return null;
  return {
    workflowId: first.workflow_id,
    name: first.workflow_name ?? componentNamesOf(draft.definition)[first.node_id] ?? first.node_id,
    nodeIds,
    outputNames: dependentOutputs(draft, nodeIds),
  };
}

type Node = Schemas['WorkflowDefinition']['root']['nodes'][number];

/** The names the instances among `ids` give to the workflow (their `outputs`), at any depth of groups. */
function instanceVariables(nodes: readonly Node[], ids: ReadonlySet<string>): string[] {
  return nodes.flatMap((node) => {
    if (node.type === 'group') return instanceVariables(node.nodes, ids);
    return node.type === 'component' && ids.has(node.id) ? node.outputs.map((output) => output.name) : [];
  });
}

/**
 * The declared outputs that come from one of the instances, straight or through the nodes that read what it gives: the
 * analysis says what each node reads (`dependencies`) and which node produces each variable (`symbols`).
 */
function dependentOutputs(draft: Schemas['Draft'], nodeIds: readonly string[]): ReadonlySet<string> {
  const ids = new Set(nodeIds);
  const unknown = new Set(instanceVariables(draft.definition.root.nodes, ids));
  let size = -1;
  // Again while a name is added: a node may come before the one whose result it reads.
  while (size !== unknown.size) {
    size = unknown.size;
    for (const dependency of draft.dependencies) {
      if (!dependency.reads.some((name) => unknown.has(name))) continue;
      for (const symbol of draft.symbols) if (symbol.node_id === dependency.node_id) unknown.add(symbol.name);
    }
  }
  return new Set(draft.definition.root.output.fields.filter((field) => unknown.has(field.variable)).map((field) => field.name));
}

/** Whether a problem of the line is a name that is unknown only because a component has no version (the notice says it). */
export function comesFromMissingVersion(missing: MissingVersion, problem: Schemas['TestLineProblem'], line: string): boolean {
  // `start` and `end` count code points.
  const name = [...line].slice(problem.start, problem.end).join('');
  if (problem.code === 'test_unknown_input') return missing.nodeIds.some((id) => name.startsWith(`${id}.`));
  if (problem.code === 'test_unknown_output') return missing.outputNames.has(name);
  return false;
}
