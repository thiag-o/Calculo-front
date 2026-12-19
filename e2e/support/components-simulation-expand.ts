// Epic 12 simulated API: how the simulation runs a workflow that uses components (F220). The epic 5 to 7 engines know the group, not
// the component, so the simulation reads an instance as the group of the version it points to: `expand` puts the function's
// blocks where the instance is, the engine analyses and runs that, and `projectAnalysis` and `componentizeTrace` give the
// answer the contract describes (the instance with its outputs and no insides in the analysis; the `component` node, with the
// nodes inside, in the trace). Test support only: the front never evaluates.
//
// What it does not do (the e2e flows of the epic do not need it): an input linked to a variable with another name than its
// own (it only reports the type mismatch of such a link, `component_input_type_mismatch`), and an output given another name than its field. The instances of the same definition and of the functions inside it
// must have different ids.
import type { Schemas } from './contract';

type Definition = Schemas['WorkflowDefinition'];
type Node = Definition['root']['nodes'][number];
type Instance = Extract<Node, { type: 'component' }>;
type Analysis = Schemas['Analysis'];
type Trace = Schemas['UnitRunTrace'];
type TraceNode = Trace['nodes'][number];

/** A version of a function as the simulation has it: its number (`null` is the draft) and what it holds. */
export interface FunctionVersion {
  workflowId: string;
  name: string;
  number: number | null;
  definition: Definition;
}

/** Finds the version a `ref` points to; `version` null asks for the draft of the function. */
export type ResolveFunction = (workflowId: string, version: number | null) => FunctionVersion | undefined;

/** One instance found in a definition, with what was put in its place. */
export interface Expanded {
  id: string;
  workflowId: string;
  name: string;
  /** The version that ran (the override or the pin); `null` while the instance has none. */
  number: number | null;
  /** The ids of the nodes inside it, at any depth. */
  inside: ReadonlySet<string>;
  /** The names the instance gives out. */
  outputs: readonly string[];
  /** The Fonte outputs read inside (they come qualified in the record inputs: `grp_pontuacao.fator`). */
  reads: readonly string[];
  /** The group that holds the instance (`null`: the root) and where it is in the document. */
  parent: string | null;
  path: string;
  /** The linear inputs of the version, with their types (to check what each one is linked to). */
  inputTypes: ReadonlyMap<string, string>;
}

export interface Expansion {
  definition: Definition;
  instances: Expanded[];
}

function idsInside(nodes: readonly Node[]): string[] {
  return nodes.flatMap((node) => [node.id, ...(node.type === 'group' ? idsInside(node.nodes) : [])]);
}

export function sourceOutputs(nodes: readonly Node[]): string[] {
  return nodes.flatMap((node) => {
    if (node.type === 'group') return sourceOutputs(node.nodes);
    return node.type === 'source' && node.mode === 'linear' ? node.outputs.map((output) => output.name) : [];
  });
}

/** Whether a definition has an instance of a component, at any depth. */
export function usesComponents(definition: Definition): boolean {
  const walk = (nodes: readonly Node[]): boolean => nodes.some((node) => node.type === 'component' || (node.type === 'group' && walk(node.nodes)));
  return walk(definition.root.nodes);
}

/** The instances of a definition, not the ones inside the functions they use, each with where it is. */
export function instancesOf(definition: Definition): { node: Instance; parent: string | null; path: string }[] {
  const found: { node: Instance; parent: string | null; path: string }[] = [];
  const walk = (nodes: readonly Node[], base: string, parent: string | null) => {
    nodes.forEach((node, index) => {
      const path = `${base}[${String(index)}]`;
      if (node.type === 'component') found.push({ node, parent, path });
      else if (node.type === 'group') walk(node.nodes, `${path}.nodes`, node.id);
    });
  };
  walk(definition.root.nodes, 'root.nodes', null);
  return found;
}

/**
 * The definition with every instance replaced by the group of its version (`overrides`: node id → version, for "Simular com a
 * v2"). An instance whose version cannot be found becomes an empty group, so the engine still reads the rest.
 */
export function expand(definition: Definition, resolve: ResolveFunction, overrides: ReadonlyMap<string, number> = new Map()): Expansion {
  const instances: Expanded[] = [];
  const nodes = (list: readonly Node[], base: string, parent: string | null): Node[] =>
    list.map((node, index): Node => {
      const path = `${base}[${String(index)}]`;
      if (node.type === 'group') return { ...node, nodes: nodes(node.nodes, `${path}.nodes`, node.id) };
      if (node.type !== 'component') return node;
      const version = overrides.get(node.id) ?? node.ref.version;
      const found = resolve(node.ref.workflow_id, version);
      const inner = found ? nodes(found.definition.root.nodes, 'root.nodes', node.id) : [];
      instances.push({
        id: node.id,
        workflowId: node.ref.workflow_id,
        name: found?.name ?? node.name,
        number: found?.number ?? null,
        inside: new Set(idsInside(inner)),
        outputs: node.outputs.map((output) => output.name),
        reads: sourceOutputs(inner),
        parent,
        path,
        inputTypes: new Map((found?.definition.root.inputs ?? []).flatMap((input) => (input.cardinality === 'linear' ? [[input.name, input.type] as [string, string]] : []))),
      });
      return { id: node.id, type: 'group', name: node.name, description: node.description, position: node.position, collapsed: node.collapsed, nodes: inner, outputs: node.outputs.map((output) => output.name) };
    });
  return { definition: { ...definition, root: { ...definition.root, nodes: nodes(definition.root.nodes, 'root.nodes', null) } }, instances };
}

/** What the API says of the instances of a definition: the version each pins and the latest published one (E12-28). */
export function usageOf(definition: Definition, latest: (workflowId: string) => number | null, names: (workflowId: string) => string | undefined): Schemas['ComponentUsage'][] {
  return instancesOf(definition).map(({ node }) => {
    const newest = latest(node.ref.workflow_id);
    return {
      node_id: node.id,
      workflow_id: node.ref.workflow_id,
      workflow_name: names(node.ref.workflow_id) ?? node.name,
      version: node.ref.version,
      latest_version: newest,
      newer_available: node.ref.version !== null && newest !== null && newest > node.ref.version,
    };
  });
}

const TYPE_WORDS: Record<string, string> = { text: 'texto', integer: 'inteiro', decimal: 'decimal', boolean: 'booleano', date: 'data' };

/** `component_input_type_mismatch`: an input linked to a variable of another type ("A entrada uf de Pontuação é texto; quantidade é inteiro."). */
function typeMismatches(engine: Analysis, original: Definition, instances: readonly Expanded[]): Schemas['WorkflowProblem'][] {
  return instancesOf(original).flatMap(({ node, path }) => {
    const expanded = instances.find((instance) => instance.id === node.id);
    return node.inputs.flatMap((link, index): Schemas['WorkflowProblem'][] => {
      const wanted = expanded?.inputTypes.get(link.name);
      const linked = engine.symbols.find((symbol) => symbol.name === link.variable && symbol.cardinality === 'linear');
      if (!expanded || wanted === undefined || !linked?.type || linked.type === wanted) return [];
      const word = (type: string) => TYPE_WORDS[type] ?? type;
      return [{
        code: 'component_input_type_mismatch',
        message: `A entrada ${link.name} de ${expanded.name} é ${word(wanted)}; ${link.variable} é ${word(linked.type)}.`,
        path: `${path}.inputs[${index}].variable`,
        node_id: node.id,
        start: null,
        end: null,
        suggestion: null,
      }];
    });
  });
}

/**
 * The analysis of the definition as the API gives it: the engine's analysis of the expanded one, with the inside of each
 * instance hidden (its blocks are the function's, frozen in the version), the outputs it gives with the origin `component`, the
 * problem of an instance without a version and the `components` list.
 */
export function projectAnalysis(engine: Analysis, original: Definition, expansion: Expansion, usages: Schemas['ComponentUsage'][]): Analysis {
  const { instances } = expansion;
  const insideAny = (id: string | null) => id !== null && instances.some((instance) => instance.inside.has(id));
  const exported = (symbol: Analysis['symbols'][number]) => instances.find((instance) => instance.inside.has(symbol.node_id ?? '') && symbol.group_id === instance.id && instance.outputs.includes(symbol.name));
  const symbols = engine.symbols.flatMap((symbol): Analysis['symbols'] => {
    if (!insideAny(symbol.node_id)) return [symbol];
    const instance = exported(symbol);
    return instance ? [{ ...symbol, origin: 'component', node_id: instance.id, group_id: instance.parent }] : [];
  });
  const withoutVersion = instancesOf(original)
    .filter(({ node }) => node.ref.version === null)
    .map(({ node, path }): Schemas['WorkflowProblem'] => ({
      code: 'component_without_version',
      message: `Publique o componente ${instances.find((instance) => instance.id === node.id)?.name ?? node.name} e escolha a versão.`,
      path: `${path}.ref.version`,
      node_id: node.id,
      start: null,
      end: null,
      suggestion: null,
    }));
  return {
    ...engine,
    problems: [...engine.problems.filter((problem) => !insideAny(problem.node_id)), ...withoutVersion, ...typeMismatches(engine, original, instances)],
    symbols,
    dependencies: engine.dependencies.filter((dependency) => !insideAny(dependency.node_id)),
    groups: engine.groups.filter((group) => !insideAny(group.node_id) && !instances.some((instance) => instance.id === group.node_id)),
    components: usages,
  };
}

/** A name read inside an instance, written with the instance in front. */
function qualify(variable: string, instances: readonly Expanded[]): string {
  const owner = instances.find((instance) => instance.reads.includes(variable));
  return owner ? `${owner.id}.${variable}` : variable;
}

/** The instance that holds a node, the outermost first. */
function holder(nodeId: string | null, instances: readonly Expanded[]): Expanded | undefined {
  return nodeId === null ? undefined : instances.find((instance) => instance.inside.has(nodeId));
}

function traceNodes(nodes: TraceNode[], instances: readonly Expanded[]): TraceNode[] {
  return nodes.map((node): TraceNode => {
    if (node.type !== 'group') return node;
    const inner = traceNodes(node.nodes as TraceNode[], instances) as (typeof node)['nodes'];
    const instance = instances.find((each) => each.id === node.node_id);
    if (!instance) return { ...node, nodes: inner };
    return { ...node, type: 'component', component: { workflow_id: instance.workflowId, workflow_name: instance.name, version: instance.number ?? 0 }, nodes: inner };
  });
}

/**
 * The trace of a record of the expanded definition as the API gives it: the instance is a `component` node with the version that
 * ran, what it read inside comes qualified in the record's inputs, and a failure inside is the instance's, with the path.
 */
export function componentizeTrace(trace: Trace, instances: readonly Expanded[]): Trace {
  if (instances.length === 0) return trace;
  const inside = holder(trace.error?.node_id ?? null, instances);
  const error = trace.error && inside ? { ...trace.error, node_id: inside.id, path: trace.error.path ?? [inside.id, trace.error.node_id as string] } : trace.error;
  return {
    ...trace,
    inputs: trace.inputs.map((input) => ({ ...input, variable: qualify(input.variable, instances) })),
    nodes: traceNodes(trace.nodes as TraceNode[], instances) as Trace['nodes'],
    error,
  };
}

/** The node a failure of a record is attributed to: the instance when it happened inside one. */
export function failedNode(nodeId: string | null, instances: readonly Expanded[]): string | null {
  return holder(nodeId, instances)?.id ?? nodeId;
}
