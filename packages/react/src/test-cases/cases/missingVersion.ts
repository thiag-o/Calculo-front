import type { Schemas } from '../../api';
import { componentNamesOf } from './componentNames';

/** The first instance of the draft without a published version (`component_without_version`), and what the lack hides. */
export interface MissingVersion {
  /** The function workflow of that instance, where it is published. */
  workflowId: string;
  name: string;
  /** Every instance without a version: the names read inside them (`grp_pontuacao.fator`) are unknown to the line. */
  nodeIds: readonly string[];
  /** The declared outputs of the workflow: the line does not know the ones that come from a component without a version. */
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
    outputNames: new Set(draft.definition.root.output.fields.map((field) => field.name)),
  };
}

/** Whether a problem of the line is a name that is unknown only because a component has no version (the notice says it). */
export function comesFromMissingVersion(missing: MissingVersion, problem: Schemas['TestLineProblem'], line: string): boolean {
  // `start` and `end` count code points.
  const name = [...line].slice(problem.start, problem.end).join('');
  if (problem.code === 'test_unknown_input') return missing.nodeIds.some((id) => name.startsWith(`${id}.`));
  if (problem.code === 'test_unknown_output') return missing.outputNames.has(name);
  return false;
}
