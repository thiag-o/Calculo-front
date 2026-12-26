// Sub-vertical "definition" of the "editor" vertical (ADR 0003): the pure reads of the definition (every node, where a node
// is, the names a node produces, how many times a variable name is used) that more than one sub-vertical needs, so each
// one lives once. A leaf: it imports only the draft's type. It also
// takes pure edits of the definition that follow a reference through the whole of it, such as renaming the alias of a
// dependency in every Fonte that uses it (ADR 0113); every other edit stays in the sub-vertical that owns it.
export { allNodes, declaredVariableNames, locateNode, nodeVariableNames, producedNames, variableNameCounts } from './nodes';
export type { ComponentNode, DefinitionNode, GroupNode, NodePlace } from './nodes';
export {
  ALIAS_MAX,
  ALIAS_PATTERN,
  BATCH_SOURCE_USER_NAME,
  DEPENDENCIES_MAX,
  dependencyUsers,
  renameDependencyInSources,
  suggestAlias,
} from './dependencies';
export type { DependencyDeclaration, DependencyUser } from './dependencies';
