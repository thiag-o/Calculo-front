// The "Campanha de referência — versões" of the epic 10 flows (backend/docs/campanha-de-referencia.md, "Épico 10"): the reference
// campaign with the v1 published and its five tests. The contract's examples are the source (WorkflowVersionsCampaign,
// TestCaseList, TestRunVersion2, TestRunDraftT1Failed, DescriptionVersion2, DescriptionDiffVersion2, ...): this file gives the
// simulated API (versions-simulation.ts) the workflow, the tests, what a run of them says for a definition, and the description
// and the text diff of the two versions the examples tell. Test support only: the front never evaluates.
import { EXAMPLES, type Schemas } from './contract';
import { baseDefinition } from './history-campaign';

type Definition = Schemas['WorkflowDefinition'];
type TestCase = Schemas['TestCase'];
type TestResult = Schemas['TestResult'];
type TestRun = Schemas['TestRun'];
type Description = Schemas['Description'];
type DescriptionDiff = Schemas['DescriptionDiff'];
type Segment = Schemas['DescriptionSegment'];

export const VERSIONS_WORKFLOW = EXAMPLES.WorkflowVersionsCampaign.name;
export const VERSIONS_WORKFLOW_ID = EXAMPLES.WorkflowVersionsCampaign.id;
/** The test "PE com 2 unidades" (T1): the one that depends on the multiplier of rule 4. */
export const T1_ID = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e01';
export const T1_NAME = 'PE com 2 unidades';
/** The multiplier of rule 4 in the v1, and the one the example's v2 sets. */
export const V1_MULTIPLIER = '1.10';
export const V2_MULTIPLIER = '1.25';
/** The base of T1: 300.00 × 0.05, before the multiplier. */
const T1_BASE = 15;

/** The definition the workflow starts with: the reference campaign, whose rule 4 of Multiplicador is 1.10 (the v1). */
export function versionsDefinition(): Definition {
  return baseDefinition();
}

type Table = Extract<Definition['root']['nodes'][number], { type: 'decision_table' }>;

function decisionTable(nodes: Definition['root']['nodes']): Table | undefined {
  for (const node of nodes) {
    if (node.type === 'decision_table' && node.id === 'td_multiplicador') return node;
    if (node.type === 'group') {
      const found = decisionTable(node.nodes);
      if (found) return found;
    }
  }
  return undefined;
}

/** The multiplier rule 4 of Multiplicador gives (the second result of the "PE" rule), as the API writes it (`1.25`). */
export function multiplierOf(definition: Definition): string {
  return decisionTable(definition.root.nodes)?.rules[3]?.then[1] ?? V1_MULTIPLIER;
}

/** `1.25` as the description writes it (`1,25`). */
const brazilian = (value: string) => value.replace('.', ',');

// --- Tests ------------------------------------------------------------------------------------------------------------------

/** The five tests of the example, T1 with the 16.50 the client first wrote (the v1 multiplier gives it). */
export function seedTestCases(): TestCase[] {
  return (structuredClone(EXAMPLES.TestCaseList.items) as unknown as TestCase[]).map((test) =>
    test.id === T1_ID
      ? { ...test, line: test.line.replace('pontos = 18.75', 'pontos = 16.50'), revision: 1, updated_by: test.created_by, updated_at: test.created_at }
      : test,
  );
}

/** What a test line expects, by output: the text after the `=>` (`pontos = 16.50; elegivel = verdadeiro`). */
export function expectedOf(line: string): Map<string, string> {
  const outputs = new Map<string, string>();
  for (const part of line.split('=>')[1]?.split(';') ?? []) {
    const [name, ...value] = part.split('=');
    if (name !== undefined && value.length > 0) outputs.set(name.trim(), value.join('=').trim());
  }
  return outputs;
}

const PASSED_BY_NAME = new Map<string, TestResult>(
  (EXAMPLES.TestRunVersion2.results as unknown as TestResult[]).map((result) => [result.name, result]),
);
const FAILED_T1 = (EXAMPLES.TestRunDraftT1Failed.results as unknown as TestResult[]).find((result) => result.test_case_id === T1_ID);

/**
 * One test against a definition. The examples give the five results of the reference campaign: the four that do not depend on the
 * multiplier of PE pass; T1 passes when its expected `pontos` is 300.00 × 0.05 × the multiplier of rule 4, and fails otherwise,
 * with the example's "Esperado 16,50 · Obtido 18,75". A test written afterwards passes, with what it expects as what it obtained.
 */
function resultOf(test: TestCase, definition: Definition): TestResult {
  const expected = expectedOf(test.line);
  if (test.id === T1_ID) {
    const obtained = (T1_BASE * Number(multiplierOf(definition))).toFixed(2);
    const equal = expected.get('pontos') === obtained;
    const template = (equal ? PASSED_BY_NAME.get(T1_NAME) : FAILED_T1) ?? PASSED_BY_NAME.get(T1_NAME);
    if (template) {
      const result = structuredClone(template);
      return {
        ...result,
        name: test.name,
        origin: test.origin,
        outcome: equal ? 'passed' : 'failed',
        fields: result.fields.map((field) =>
          field.name === 'pontos' ? { ...field, expected: expected.get('pontos') ?? field.expected, obtained, equal } : field,
        ),
      };
    }
  }
  const template = PASSED_BY_NAME.get(test.name);
  if (template) return { ...structuredClone(template), test_case_id: test.id, origin: test.origin };
  const fields = [...expected].map(([name, value]) => ({ name, expected: value, obtained: value, equal: true }));
  const base = structuredClone(PASSED_BY_NAME.get(T1_NAME)!);
  return { ...base, test_case_id: test.id, name: test.name, origin: test.origin, outcome: 'passed', fields: fields as TestResult['fields'], trace: null };
}

/** A run of the tests on a definition, ordered by name (the API's order). `trace` only in the run on demand. */
export function runTests(tests: readonly TestCase[], definition: Definition, target: TestRun['target'], ranAt: string, withTrace: boolean): TestRun {
  const results = [...tests]
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    .map((test) => {
      const result = resultOf(test, definition);
      return withTrace ? result : { ...result, trace: null };
    });
  const failed = results.filter((result) => result.outcome === 'failed').length;
  const invalid = results.filter((result) => result.outcome === 'invalid').length;
  return { target, ran_at: ranAt, summary: { total: results.length, passed: results.length - failed - invalid, failed, invalid }, results };
}

// --- Description and diff ---------------------------------------------------------------------------------------------------

/** The `value` segments of the example that tell the multiplier of rule 4: written again with the multiplier of the definition. */
function withMultiplier<T>(value: T, multiplier: string): T {
  const text = JSON.stringify(value);
  const marker = '"kind":"value","text":"1,25"';
  return JSON.parse(text.split(marker).join(`"kind":"value","text":"${brazilian(multiplier)}"`)) as T;
}

/** The description of a definition: the example's, with the multiplier of rule 4 of this one, for a version or for the draft. */
export function describe(definition: Definition, target: Schemas['DefinitionTarget'], tests: readonly TestCase[]): Description {
  const base = structuredClone(EXAMPLES.DescriptionVersion2) as unknown as Description;
  const description = withMultiplier({ ...base, target }, multiplierOf(definition));
  const clients = tests.filter((test) => test.origin === 'client').length;
  const text = `5 testes: 4 do cliente e 1 do configurador`;
  return JSON.parse(JSON.stringify(description).split(text).join(`${String(tests.length)} testes: ${String(clients)} do cliente e ${String(tests.length - clients)} do configurador`)) as Description;
}

/** The description as Markdown, for **Baixar Markdown**: the example's text with the multiplier of the definition. */
export function describeMarkdown(definition: Definition, target: Schemas['DefinitionTarget']): { text: string; filename: string } {
  const source = target.kind === 'draft' ? EXAMPLES.DescriptionMarkdownDraft : EXAMPLES.DescriptionMarkdownVersion;
  const text = source.split('multiplicador` = 1,25').join(`multiplicador\` = ${brazilian(multiplierOf(definition))}`);
  const slug = 'campanha-de-referencia-versoes';
  return { text, filename: target.kind === 'version' ? `${slug}-v${String(target.version)}.md` : `${slug}-rascunho.md` };
}

/** The text diff between two definitions: the example's change of the multiplier, from what `from` has to what `to` has. */
export function diffOf(
  from: { definition: Definition; target: Schemas['DefinitionTarget'] } | null,
  to: { definition: Definition; target: Schemas['DefinitionTarget'] },
  tests: DescriptionDiff['tests'],
): DescriptionDiff {
  const before = from ? multiplierOf(from.definition) : null;
  const after = multiplierOf(to.definition);
  const example = structuredClone(EXAMPLES.DescriptionDiffVersion2) as unknown as DescriptionDiff;
  const changed = before !== null && before !== after;
  const changes = changed ? withMultiplier(example.changes, after).map((change) => withBefore(change, before)) : [];
  return { from: from?.target ?? null, to: to.target, changes, tests };
}

function withBefore(change: DescriptionDiff['changes'][number], before: string): DescriptionDiff['changes'][number] {
  const segments: Segment[] = change.segments.map((segment) => (segment.kind === 'value' && segment.text === '1,10' ? { ...segment, text: brazilian(before) } : segment));
  return { ...change, segments };
}
