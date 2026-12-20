// The "Campanha de referência — versões" of the epic 10 flows (backend/docs/campanha-de-referencia.md, "Épico 10"): the
// reference campaign with the v1 published and its five tests. The definition is the one of the epic 6 to 9 simulations
// (CAMPAIGN_DEFINITION_6, with `periodo`), so the preview, "Calcular", the batch and the simulation with the reference file
// are calculated by the epic 7 engine over the data of the campaign. The contract's examples are the source of what that
// engine does not tell (WorkflowVersionsCampaign, TestCaseList, TestRunVersion2, TestRunDraftT1Failed, DescriptionVersion2,
// DescriptionDiffVersion2, ...): this file gives the simulated API (versions-simulation.ts) the tests, what a run of them says
// for a definition, the description and the text diff, and gives the specs of e2e/epic-10/ the file of the tests of the client
// and what changes from the v1 to a multiplier of rule 4. Test support only: the front never evaluates.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAMPAIGN_DEFINITION_6, DATA_MONTH } from '../epic-6/support/campaign';
import { runBatch } from '../epic-7/support/engine';
import { instancesOf } from './components-simulation-expand';
import { EXAMPLES, type Schemas } from './contract';
import type { E2EMode } from './fixtures';

type Definition = Schemas['WorkflowDefinition'];
type WorkflowNode = Definition['root']['nodes'][number];
type TestCase = Schemas['TestCase'];
type TestResult = Schemas['TestResult'];
type TestRun = Schemas['TestRun'];
type Description = Schemas['Description'];
type DescriptionDiff = Schemas['DescriptionDiff'];
type Segment = Schemas['DescriptionSegment'];

export const VERSIONS_WORKFLOW = EXAMPLES.WorkflowVersionsCampaign.name;
export const VERSIONS_WORKFLOW_ID = EXAMPLES.WorkflowVersionsCampaign.id;
/** The message `prepare-local` gives the v1 of each of its workflows (backend E10-21). */
export const PREPARE_LOCAL_MESSAGE = 'Versão inicial criada pelo prepare-local';
/** The test "PE com 2 unidades" (T1): the one that depends on the multiplier of rule 4. */
export const T1_ID = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e01';
export const T1_NAME = 'PE com 2 unidades';
/** The multiplier of rule 4 in the v1, and the one the example's v2 sets. */
export const V1_MULTIPLIER = '1.10';
export const V2_MULTIPLIER = '1.25';
/** The output of T1 the client wrote (with the v1 multiplier) and the one after the change of the roteiro. */
export const T1_V1_POINTS = '16.50';
export const T1_V2_POINTS = '18.75';
/** The justification and the message of the roteiro (global plan, epic 10). */
export const T1_JUSTIFICATION = 'Cliente aprovou o multiplicador de 1,25 para PE.';
export const V2_MESSAGE = 'Ajusta multiplicador de PE para 1,25';
export const RETURN_REASON = 'Falta o aceite do cliente.';
/** The name of the Decision Table of the multiplier and the rule of PE (the fourth). */
export const MULTIPLIER_TABLE = 'Multiplicador';
export const PE_RULE = 4;
/** The base of T1: 300.00 × 0.05, before the multiplier. */
const T1_BASE = 15;

/** The definition the workflow starts with: the reference campaign, whose rule 4 of Multiplicador is 1.10 (the v1). */
export function versionsDefinition(): Definition {
  return structuredClone(CAMPAIGN_DEFINITION_6);
}

type Table = Extract<WorkflowNode, { type: 'decision_table' }>;

function multiplierTable(nodes: readonly WorkflowNode[]): Table | undefined {
  for (const node of nodes) {
    if (node.type === 'decision_table' && node.name === MULTIPLIER_TABLE) return node;
    if (node.type === 'group') {
      const found = multiplierTable(node.nodes);
      if (found) return found;
    }
  }
  return undefined;
}

/** The position of the `multiplicador` result in the table (the second one in the campaign). */
function multiplierColumn(table: Table): number {
  return Math.max(0, table.results.findIndex((result) => result.name === 'multiplicador'));
}

/** The multiplier rule 4 of Multiplicador gives, as the API writes it (`1.25`). */
export function multiplierOf(definition: Definition): string {
  const table = multiplierTable(definition.root.nodes);
  return table?.rules[PE_RULE - 1]?.then[multiplierColumn(table)] ?? V1_MULTIPLIER;
}

/** The definition with the multiplier of rule 4 of Multiplicador changed (the same in both modes: found by the table name). */
export function withMultiplier(definition: Definition, multiplier: string): Definition {
  const changed = structuredClone(definition);
  const table = multiplierTable(changed.root.nodes);
  if (!table) throw new Error(`A definição não tem a Tabela de Decisão ${MULTIPLIER_TABLE}.`);
  const rule = table.rules[PE_RULE - 1];
  if (!rule) throw new Error(`A Tabela ${MULTIPLIER_TABLE} não tem a regra ${String(PE_RULE)}.`);
  rule.then[multiplierColumn(table)] = multiplier;
  return changed;
}

/** `1.25` as the description writes it (`1,25`). */
const brazilian = (value: string) => value.replace('.', ',');

// --- Tests ------------------------------------------------------------------------------------------------------------------

/** The five tests of the example, T1 with the 16.50 the client first wrote (the v1 multiplier gives it). */
export function seedTestCases(): TestCase[] {
  return (structuredClone(EXAMPLES.TestCaseList.items) as unknown as TestCase[]).map((test) =>
    test.id === T1_ID
      ? { ...test, line: test.line.replace(`pontos = ${T1_V2_POINTS}`, `pontos = ${T1_V1_POINTS}`), revision: 1, updated_by: test.created_by, updated_at: test.created_at }
      : test,
  );
}

/** The name of the file of the tests of the client (backend `tests/fixtures/reference_campaign/`, B258). */
export const TEST_FILE_NAME = 'test_cases_versions.txt';

/** A test as a line of the import file (E10-9): `teste "nome" <entradas> => <saídas>`. */
export const fileLine = (name: string, line: string) => `teste "${name}" ${line}`;

/** The backend's folder: FLUXO_BACKEND_DIR (worktree mode) or ../backend, as `pnpm generate:api`. */
function backendDir(): string {
  const configured = process.env.FLUXO_BACKEND_DIR?.trim();
  return configured ? resolve(configured) : resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'backend');
}

/**
 * The file of the tests of the client in the mode of the test: in real mode the backend's `test_cases_versions.txt`, read from
 * FLUXO_BACKEND_DIR; in simulated mode the four tests of the client of the example, one per line, as the backend writes them.
 */
export function clientTestFile(mode: E2EMode): string {
  if (mode === 'simulated') {
    const lines = seedTestCases()
      .filter((test) => test.origin === 'client')
      .map((test) => fileLine(test.name, test.line));
    return `# Testes do cliente da campanha de referência — versões\n${lines.join('\n')}\n`;
  }
  const path = resolve(backendDir(), 'tests', 'fixtures', 'reference_campaign', TEST_FILE_NAME);
  if (!existsSync(path)) throw new Error(`Modo real: o arquivo dos testes do cliente não existe em ${path}. Defina FLUXO_BACKEND_DIR com a pasta do back (B258).`);
  return readFileSync(path, 'utf8');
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
 * with the example's "Esperado 16,50 · Obtido 18,75". T1 is found by its name, so a copy of the workflow (with the tests
 * imported again, new ids) behaves the same. A test written afterwards passes, with what it expects as what it obtained.
 */
function resultOf(test: TestCase, definition: Definition): TestResult {
  const expected = expectedOf(test.line);
  if (test.name === T1_NAME) {
    const obtained = (T1_BASE * Number(multiplierOf(definition))).toFixed(2);
    const equal = expected.get('pontos') === obtained;
    const template = (equal ? PASSED_BY_NAME.get(T1_NAME) : FAILED_T1) ?? PASSED_BY_NAME.get(T1_NAME);
    if (template) {
      const result = structuredClone(template);
      return {
        ...result,
        test_case_id: test.id,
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
function withMultiplierText<T>(value: T, multiplier: string): T {
  const text = JSON.stringify(value);
  // The members of a segment come in the order of the contract (`kind`, `workflow_id`, `version`, `text`): only `kind` and `text` matter here.
  const marker = /("kind":"value",(?:"[a-z_]+":(?:null|\d+),)*"text":)"1,25"/g;
  return JSON.parse(text.replace(marker, `$1"${brazilian(multiplier)}"`)) as T;
}

/** What the description of a workflow says of it: its id, name and objective (a copy has its own). */
export interface DescribedWorkflow {
  id: string;
  name: string;
  objective: string | null;
}

/** The description of a definition: the example's, with the multiplier of rule 4 of this one, for a version or for the draft. */
export function describe(definition: Definition, target: Schemas['DefinitionTarget'], tests: readonly TestCase[], workflow: DescribedWorkflow): Description {
  const base = structuredClone(EXAMPLES.DescriptionVersion2) as unknown as Description;
  const description = withMultiplierText({ ...base, target, workflow: { id: workflow.id, name: workflow.name }, objective: workflow.objective ?? base.objective }, multiplierOf(definition));
  const clients = tests.filter((test) => test.origin === 'client').length;
  const text = `5 testes: 4 do cliente e 1 do configurador`;
  return JSON.parse(JSON.stringify(description).split(text).join(`${String(tests.length)} testes: ${String(clients)} do cliente e ${String(tests.length - clients)} do configurador`)) as Description;
}

/** The description as Markdown, for **Baixar Markdown**: the example's text with the multiplier of the definition. */
export function describeMarkdown(definition: Definition, target: Schemas['DefinitionTarget'], workflow: DescribedWorkflow): { text: string; filename: string } {
  const source = target.kind === 'draft' ? EXAMPLES.DescriptionMarkdownDraft : EXAMPLES.DescriptionMarkdownVersion;
  const text = source
    .split('multiplicador` = 1,25')
    .join(`multiplicador\` = ${brazilian(multiplierOf(definition))}`)
    .split(`# ${VERSIONS_WORKFLOW}`)
    .join(`# ${workflow.name}`);
  const slug = workflow.name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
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
  const multiplier = changed ? withMultiplierText(example.changes, after).map((change) => withBefore(change, before)) : [];
  return { from: from?.target ?? null, to: to.target, changes: [...multiplier, ...componentChanges(from?.definition ?? null, to.definition)], tests };
}

/**
 * The change of an instance whose pinned version moved (epic 12, E12-24): "Pontuação: o componente passou da v1 para a v2." The
 * example of the contract (`DescriptionDiffComponentVersion`) with the name of the instance and the two numbers of this one.
 */
function componentChanges(from: Definition | null, to: Definition): DescriptionDiff['changes'] {
  if (!from) return [];
  const before = new Map(instancesOf(from).map(({ node }) => [node.id, node.ref.version]));
  const template = (EXAMPLES.DescriptionDiffComponentVersion as unknown as DescriptionDiff).changes[0];
  if (!template) return [];
  return instancesOf(to).flatMap(({ node }) => {
    const old = before.get(node.id);
    if (old === undefined || old === null || node.ref.version === null || old === node.ref.version) return [];
    const segments: Segment[] = [
      { kind: 'text', text: `${node.name}: o componente passou da `, workflow_id: null, version: null },
      { kind: 'value', text: `v${String(old)}`, workflow_id: null, version: null },
      { kind: 'text', text: ' para a ', workflow_id: null, version: null },
      { kind: 'value', text: `v${String(node.ref.version)}`, workflow_id: null, version: null },
      { kind: 'text', text: '.', workflow_id: null, version: null },
    ];
    return [{ ...template, node_id: node.id, segments }];
  });
}

function withBefore(change: DescriptionDiff['changes'][number], before: string): DescriptionDiff['changes'][number] {
  const segments: Segment[] = change.segments.map((segment) => (segment.kind === 'value' && segment.text === '1,10' ? { ...segment, text: brazilian(before) } : segment));
  return { ...change, segments };
}

/** "Multiplicador, regra 4: multiplicador passou de 1,10 para 1,25.": the sentence of the diff of the roteiro. */
export function multiplierSentence(before: string, after: string): string {
  return `${MULTIPLIER_TABLE}, regra ${String(PE_RULE)}: multiplicador passou de ${brazilian(before)} para ${brazilian(after)}.`;
}

// --- What the multiplier changes in the batch -----------------------------------------------------------------------------

/** A record of the campaign whose `pontos` the multiplier of rule 4 changes, with both values. */
export interface ChangedRecord {
  key: { nota_id: string; item_seq: string };
  before: string;
  after: string;
}

/**
 * The records of February 2026 whose `pontos` change when rule 4 goes from 1.10 to `multiplier`: the ones of PE that reach rule
 * 4 (value under 1.000,00 and quantity under 10). Calculated by the epic 7 engine (checked against the hand-counted records of
 * epic 5) over the campaign: the same in both modes, because the backend's data are the ones of the campaign (B98).
 */
export function recordsChangedBy(multiplier: string): ChangedRecord[] {
  const values = { periodo: { start: DATA_MONTH.start, end: DATA_MONTH.end } };
  const before = runBatch(CAMPAIGN_DEFINITION_6, values, 'tenant', 'workflow').records;
  const after = runBatch(withMultiplier(CAMPAIGN_DEFINITION_6, multiplier), values, 'tenant', 'workflow').records;
  const changed: ChangedRecord[] = [];
  before.forEach((record, index) => {
    const points = (each: typeof record | undefined) => {
      const value = each?.trace?.outputs.pontos;
      return typeof value === 'string' ? value : null;
    };
    const old = points(record);
    const now = points(after[index]);
    if (old !== null && now !== null && old !== now) {
      changed.push({ key: { nota_id: record.recordKey.nota_id ?? '', item_seq: record.recordKey.item_seq ?? '' }, before: old, after: now });
    }
  });
  return changed;
}
