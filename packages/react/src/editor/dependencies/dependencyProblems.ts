// Where the problems of the dependencies show (C3). The `path` points into the analysed definition: `dependencies[1].version`,
// `dependencies[1].parameters` and `dependencies[1].parameters[0].value` belong to the dependency; the ones that name no field
// (`dependency_cycle`, `dependency_depth_exceeded`, `dependency_total_exceeded`, the others of the dependency) show at the top of
// its item. The ones of a source (`…dependency`, the column, `…links`) have a `node_id` and show in the block.
import type { WorkflowProblem } from '../draft';
import { isUnder } from '../properties';

export const DEPENDENCIES_PATH = 'dependencies';

export function dependencyPath(index: number): string {
  return `${DEPENDENCIES_PATH}[${index}]`;
}

/** The problems of a dependency, by the field they show at. */
export interface DependencyProblems {
  alias: WorkflowProblem[];
  version: WorkflowProblem[];
  /** The ones of the parameters (`…parameters`, `…parameters[m].value`). */
  parameters: WorkflowProblem[];
  /** The ones that match no field: they show at the top of the item. */
  other: WorkflowProblem[];
}

/** Sorts the problems under `at` (the dependency's path in the analysed definition) by field. */
export function dependencyProblems(problems: readonly WorkflowProblem[], at: string | null): DependencyProblems {
  const sorted: DependencyProblems = { alias: [], version: [], parameters: [], other: [] };
  if (at === null) return sorted;
  for (const problem of problems) {
    const path = problem.path;
    if (problem.node_id || path === null || !isUnder(path, at)) continue;
    if (path === `${at}.alias`) sorted.alias.push(problem);
    else if (path === `${at}.version`) sorted.version.push(problem);
    else if (isUnder(path, `${at}.parameters`)) sorted.parameters.push(problem);
    else sorted.other.push(problem);
  }
  return sorted;
}

/**
 * The problems of the dependencies as a whole (`dependencies`, not one of them): they show at the top of the section. The problem
 * of a dependency removed after the analysis goes away with it, instead of passing to the neighbour (ADR 0044).
 */
export function sectionProblems(problems: readonly WorkflowProblem[]): WorkflowProblem[] {
  return problems.filter(
    (problem) => !problem.node_id && problem.path !== null && isUnder(problem.path, DEPENDENCIES_PATH) && !/^dependencies\[\d+\]/.test(problem.path),
  );
}
