// Who is who in the list of dependencies, by object and not by position (ADR 0044, the same pattern as the parameters'
// parameterIdentity). An edited dependency passes its key to the object that replaces it, so a dependency keeps its React
// key, its problems (found in the analysed definition) and its merge key while the analysis of the latest change is on the way.
import type { DependencyDeclaration } from '../definition';
import type { CompleteDefinition } from '../draft';

const keys = new WeakMap<object, number>();
/** The name of the workflow, known when the person chose it, until the analysis brings it (`workflow_dependencies`). */
const chosenNames = new WeakMap<object, string>();
let lastKey = 0;

/** The key of the dependency: the same for the object and for every edited version of it. */
export function dependencyKey(dependency: DependencyDeclaration): number {
  let key = keys.get(dependency);
  if (key === undefined) {
    lastKey += 1;
    key = lastKey;
    keys.set(dependency, key);
  }
  return key;
}

/** Where the dependency is in `list`: the same object or an edited version of it. `-1` when it is not there. */
export function indexOfDependency(list: readonly DependencyDeclaration[] | undefined, dependency: DependencyDeclaration): number {
  if (!list) return -1;
  const same = list.indexOf(dependency);
  if (same >= 0) return same;
  const key = keys.get(dependency);
  if (key === undefined) return -1;
  return list.findIndex((candidate) => keys.get(candidate) === key);
}

/** The name the person saw when choosing the workflow, or `null` (a dependency read from the draft has none). */
export function chosenName(dependency: DependencyDeclaration): string | null {
  return chosenNames.get(dependency) ?? null;
}

/** A new dependency, remembering the name of its workflow for the item to show before the analysis brings it. */
export function newDependency(alias: string, workflow: { id: string; name: string }, version: number): DependencyDeclaration {
  const dependency: DependencyDeclaration = { alias, workflow_id: workflow.id, version, parameters: [] };
  chosenNames.set(dependency, workflow.name);
  return dependency;
}

function carryOver(from: DependencyDeclaration, to: DependencyDeclaration): void {
  if (!keys.has(to)) keys.set(to, dependencyKey(from));
  const name = chosenNames.get(from);
  if (name !== undefined && !chosenNames.has(to)) chosenNames.set(to, name);
}

/** The definition with the dependencies changed by `apply`. */
export function updateDependencies(
  definition: CompleteDefinition,
  apply: (dependencies: readonly DependencyDeclaration[]) => DependencyDeclaration[],
): CompleteDefinition {
  return { ...definition, dependencies: apply(definition.dependencies) };
}

/** The definition with `dependency` (found by its key) replaced by what `apply` gives; the new object keeps the key. */
export function updateDependency(
  definition: CompleteDefinition,
  dependency: DependencyDeclaration,
  apply: (current: DependencyDeclaration, definition: CompleteDefinition) => DependencyDeclaration,
): CompleteDefinition {
  const index = indexOfDependency(definition.dependencies, dependency);
  if (index < 0) return definition;
  const current = definition.dependencies[index]!;
  const next = apply(current, definition);
  if (next === current) return definition;
  carryOver(current, next);
  return updateDependencies(definition, (all) => all.map((item, at) => (at === index ? next : item)));
}

/** The list without `dependency`. */
export function withoutDependency(dependencies: readonly DependencyDeclaration[], dependency: DependencyDeclaration): DependencyDeclaration[] {
  const index = indexOfDependency(dependencies, dependency);
  return dependencies.filter((_, at) => at !== index);
}
