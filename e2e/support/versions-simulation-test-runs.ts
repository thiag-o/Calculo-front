// Epic 10/12 simulated API: the run of the tests over a definition, with the trace the backend gives for a workflow function.
// The examples of the contract (versions-campaign.ts) hold the traces of the campaign: the five Fonte blocks and the group. The backend
// traces a function with the blocks of the function alone, and lists as its inputs what the function receives followed by what
// its Fonte blocks read (rehearsal 2 of the epic 12, `POST …/draft/test-runs` of a function: Fonte `fator`, Tabela de Decisão,
// two Cálculos). A function here is the group the campaign componentized, so its blocks are the ones inside that group's trace.
import type { Schemas } from './contract';
import { runTests } from './versions-campaign';
import type { Definition } from './versions-simulation-model';

type TestRun = Schemas['TestRun'];
type Trace = Schemas['UnitRunTrace'];
type TraceNode = Trace['nodes'][number];
type GroupTrace = Extract<TraceNode, { type: 'group' }>;

/** What the trace of a function says: the blocks inside the group, and the inputs of the group followed by what the Fonte blocks read. */
function functionTrace(trace: Trace): Trace {
  const group = trace.nodes.find((node): node is GroupTrace => node.type === 'group');
  if (!group) return trace;
  const given = Object.entries(group.inputs).map(([variable, value]) => ({ variable, value, origin: null }));
  const read = group.nodes.flatMap((node) => (node.type === 'source' && node.mode === 'linear' ? Object.entries(node.values).map(([variable, value]) => ({ variable, value, origin: null })) : []));
  return { ...trace, inputs: [...given, ...read] as Trace['inputs'], nodes: group.nodes };
}

/** `runTests`, with the trace of a function when the definition is one; a batch workflow keeps the trace of the campaign. */
export function runTestsOn(
  tests: Parameters<typeof runTests>[0],
  definition: Definition,
  target: TestRun['target'],
  ranAt: string,
  withTrace: boolean,
): TestRun {
  const run = runTests(tests, definition, target, ranAt, withTrace);
  if (definition.kind !== 'function') return run;
  return { ...run, results: run.results.map((result) => (result.trace ? { ...result, trace: functionTrace(result.trace) } : result)) };
}
