// Support for the tests that simulate `POST …/draft/analysis` (not a test and not shipped in the package): the one place that
// builds the answer, typed by the contract, so a new required field of `Analysis` breaks the typecheck here, once, and not a
// test that waits for the screen under load (D267).
import type { Schemas } from '../../api';

/** The answer of the analysis: every field the contract requires (no problems, no symbols, no instances), with `changes` over it. */
export function analysisResponse(changes: Partial<Schemas['Analysis']> = {}): Schemas['Analysis'] {
  return { problems: [], symbols: [], dependencies: [], order: [], groups: [], components: [], workflow_dependencies: [], ...changes };
}

/** The answer of the analysis of `draft`: what the draft already carries (problems, symbols, dependencies, order, groups, components, workflow_dependencies). */
export function analysisOf(draft: Schemas['Draft'], changes: Partial<Schemas['Analysis']> = {}): Schemas['Analysis'] {
  return analysisResponse({
    problems: draft.problems,
    symbols: draft.symbols,
    dependencies: draft.dependencies,
    order: draft.order,
    groups: draft.groups,
    components: draft.components,
    workflow_dependencies: draft.workflow_dependencies,
    ...changes,
  });
}
