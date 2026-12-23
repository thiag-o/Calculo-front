// Actions and locators of the epic 12 screens (Novo workflow with the type, the editor of the function, the component on the
// canvas and in the properties, Componentizar, Inserir componente, the notice of the new version, the Overview of the function
// with Interface and Usado em, the nested trace), by what the user sees, and the preparation of the copies each flow works on.
// The ones of the editor, of the panel and of the versions are in e2e/epic-4 to e2e/epic-11.
//
// What each flow works on (global plan, epic 12, "Ambiente do teste de integração"):
// - to componentize: a copy of the "Campanha de referência — para componentizar" made by the test (in simulated mode, of the "—
//   versões", which has the same group "Pontuação" and its v1 published), never the one `prepare-local` made;
// - to publish the v2: a copy of the function "Pontuação da campanha" and a copy of the "— componente" pointing to it (in
//   simulated mode, the componentization of a copy does it: the function is born in the test).
import type { Locator, Page } from '@playwright/test';
import { callApi } from '../../epic-2/support/screens';
import { signInForApi, properties, canvas } from '../../epic-4/support/screens';
import { trackCreatedWorkflow } from '../../epic-5/support/created-workflows';
import { workflowId } from '../../epic-6/support/screens';
import { decideVersion, importTestFile, setMultiplier, submitVersion, updateT1, useApiAs, type VersionsCopy } from '../../epic-10/support/screens';
import { expectedReprocessingCsv, runBatchThroughApi } from '../../epic-11/support/screens';
import type { Schemas } from '../../support/contract';
import { publishFirstVersion, publishSavedDraft } from '../../support/published-version';
import { T1_JUSTIFICATION, T1_V2_POINTS, TEST_FILE_NAME, V2_MESSAGE, V2_MULTIPLIER, VERSIONS_WORKFLOW, clientTestFile, recordsChangedBy, type ChangedRecord } from '../../support/versions-campaign';
import { expect, type Epic12 } from './fixtures';

type Definition = Schemas['WorkflowDefinition'];
type Node = Definition['root']['nodes'][number];

/** The workflows of `prepare-local` the flows read (the real ones; the simulated one that stands for the first is in `SOURCE`). */
export const FUNCTION_WORKFLOW = 'Pontuação da campanha';
export const COMPONENT_WORKFLOW = 'Campanha de referência — componente';
export const ORIGINAL_WORKFLOW = 'Campanha de referência';

/** The workflow the flows copy to componentize, by mode. */
export const SOURCE = { real: 'Campanha de referência — para componentizar', simulated: VERSIONS_WORKFLOW } as const;

/** The group the flows componentize (its id in the reference campaign) and the name its instance keeps. */
export const GROUP_ID = 'grp_pontuacao';
export const GROUP_NAME = 'Pontuação';

/** The five inputs and the two outputs of the function born from the group (global plan, epic 12). */
export const INPUT_NAMES = ['categoria', 'quantidade', 'teto_pontos_item', 'uf', 'valor_item'] as const;
export const OUTPUT_NAMES = ['elegivel', 'pontos'] as const;

/** The record of the roteiro 6 and the points the reference campaign gives it. */
export const KEY = { nota_id: '10', item_seq: '2' } as const;

// --- Preparation -------------------------------------------------------------------------------------------------------------

/** A copy of the workflow to componentize: its saved draft and its v1 published, made by the Admin through the API. */
export async function prepareComponentizeCopy(page: Page, epic12: Epic12, name: string): Promise<VersionsCopy> {
  expect(name, 'o nome da cópia leva " e2e " para ser reconhecida').toContain(' e2e ');
  const apiOrigin = await signInForApi(page, epic12.account('admin'));
  const sourceId = await workflowId(page, apiOrigin, SOURCE[epic12.mode]);
  const draft = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${sourceId}/draft`);
  expect(draft.status, `ler o rascunho de ${SOURCE[epic12.mode]}`).toBe(200);
  const created = await callApi(page, apiOrigin, 'POST', '/v1/workflows', { name, kind: 'batch' } satisfies Schemas['NewWorkflow']);
  expect(created.status, `criar o workflow pela API (${String(created.code)})`).toBe(201);
  const workflow = created.body as Schemas['Workflow'];
  try {
    const saved = await callApi(page, apiOrigin, 'PUT', `/v1/workflows/${workflow.id}/draft`, {
      revision: workflow.draft.revision,
      definition: (draft.body as Schemas['Draft']).definition,
    } satisfies Schemas['DraftUpdate']);
    expect(saved.status, `gravar o rascunho pela API (${String(saved.code)})`).toBe(200);
    await publishFirstVersion(page, apiOrigin, workflow.id);
  } catch (error) {
    trackCreatedWorkflow(page, apiOrigin, workflow.id);
    throw error;
  }
  return { apiOrigin, id: workflow.id, name };
}

/** What Componentizar made, through the API: the function, and the draft of the copy with its instance. */
export interface Componentized {
  functionId: string;
  functionName: string;
  /** The `test_cases_renamed` of the answer. */
  renamedTests: number;
}

/** Componentizes the group of a copy through the API (`POST …/draft/componentizations`) into the function `functionName`. */
export async function componentizeThroughApi(page: Page, copy: VersionsCopy, functionName: string, groupId: string = GROUP_ID): Promise<Componentized> {
  const read = await callApi(page, copy.apiOrigin, 'GET', `/v1/workflows/${copy.id}`);
  expect(read.status, 'ler a cópia').toBe(200);
  const { draft } = read.body as Schemas['Workflow'];
  const made = await callApi(page, copy.apiOrigin, 'POST', `/v1/workflows/${copy.id}/draft/componentizations`, {
    revision: draft.revision,
    group_id: groupId,
    name: functionName,
  } satisfies Schemas['ComponentizationRequest']);
  expect(made.status, `componentizar o grupo (${String(made.code)})`).toBe(201);
  const result = made.body as Schemas['ComponentizationResult'];
  trackCreatedWorkflow(page, copy.apiOrigin, result.function.id);
  return { functionId: result.function.id, functionName, renamedTests: result.test_cases_renamed };
}

/** Imports the file of tests of the client into the function (`test_cases_versions.txt`), through the API. */
export async function importFunctionTests(page: Page, epic12: Epic12, apiOrigin: string, functionId: string): Promise<void> {
  const imported = await importTestFile(page, apiOrigin, functionId, TEST_FILE_NAME, clientTestFile(epic12.mode));
  expect(imported.status, `importar os testes da função (${String(imported.code)})`).toBe(201);
}

/** The function published as v1 (tests imported, sent, approved, published) through the API, by the Admin. */
export async function publishFunctionV1(page: Page, epic12: Epic12, copy: VersionsCopy, made: Componentized): Promise<void> {
  await importFunctionTests(page, epic12, copy.apiOrigin, made.functionId);
  await publishSavedDraft(page, copy.apiOrigin, made.functionId, 'Pontuação do item da campanha (e2e)');
}

/** A copy componentized and its function published as v1, ready for the flows that start after the roteiro 6. */
export async function prepareComponentizedCopy(page: Page, epic12: Epic12, name: string): Promise<{ copy: VersionsCopy; made: Componentized }> {
  const copy = await prepareComponentizeCopy(page, epic12, name);
  const made = await componentizeThroughApi(page, copy, `${GROUP_NAME} e2e ${name.split(' ').at(-1) ?? ''}`);
  await publishFunctionV1(page, epic12, copy, made);
  return { copy, made };
}

/** Pins the version of the instance of the copy to `version` through the API (the choice of the version in the properties). */
export async function pinInstance(page: Page, copy: VersionsCopy, instanceId: string, version: number): Promise<void> {
  const read = await callApi(page, copy.apiOrigin, 'GET', `/v1/workflows/${copy.id}/draft`);
  expect(read.status, 'ler o rascunho da cópia').toBe(200);
  const draft = read.body as Schemas['Draft'];
  const change = (nodes: readonly Node[]): Node[] =>
    nodes.map((node) => {
      if (node.type === 'component' && node.id === instanceId) return { ...node, ref: { ...node.ref, version } };
      return node.type === 'group' ? { ...node, nodes: change(node.nodes) } : node;
    });
  const saved = await callApi(page, copy.apiOrigin, 'PUT', `/v1/workflows/${copy.id}/draft`, {
    revision: draft.revision,
    definition: { ...draft.definition, root: { ...draft.definition.root, nodes: change(draft.definition.root.nodes) } },
  } satisfies Schemas['DraftUpdate']);
  expect(saved.status, `fixar a v${String(version)} na instância (${String(saved.code)})`).toBe(200);
}

// --- Locators ----------------------------------------------------------------------------------------------------------------

/** The instance on the canvas: "Pontuação, Componente" (with what comes after it: the version, the state). */
export const instanceNode = (page: Page, name: string = GROUP_NAME) => canvas(page).getByRole('group', { name: new RegExp(`^${name}, Componente`) });

/** The properties of the instance: the version, the inputs, the outputs. */
export const instanceVersion = (page: Page) => properties(page).getByRole('combobox', { name: 'Versão', exact: true });

/** The notice of the new version in the properties of the instance. */
export const newVersionNotice = (page: Page) => page.getByRole('region', { name: 'Versão nova do componente' });

/** The Componentizar dialog of a group. */
export const componentizeDialog = (page: Page, group: string = GROUP_NAME) => page.getByRole('dialog', { name: `Componentizar o grupo ${group}` });

/** The block names as the trace lists them inside a component (the list "Blocos de Pontuação"). */
export const insideBlocks = (form: Locator, component: string = GROUP_NAME) => form.getByRole('list', { name: `Blocos de ${component}` });

// --- The second version of the function ---------------------------------------------------------------------------------------

/**
 * "Someone publishes the v2 of the function" (rule 4 of Multiplicador at 1.25): in simulated mode the hook of the simulation; in
 * real mode the roteiro 8 through the API, by the roles (the Configurador saves the multiplier, the Aprovador changes the test of
 * PE with the justification, the Configurador sends, the Aprovador approves and publishes: `prepareVersion2` of the epic 10).
 * Returns the number of the version. The page ends with the API session of the last person.
 */
export async function publishFunctionV2(page: Page, epic12: Epic12, apiOrigin: string, functionId: string): Promise<number> {
  if (epic12.publishFunctionVersion) return epic12.publishFunctionVersion(functionId, V2_MESSAGE, V2_MULTIPLIER);
  await useApiAs(page, apiOrigin, epic12.account('configurator'));
  await setMultiplier(page, apiOrigin, functionId, V2_MULTIPLIER);
  await useApiAs(page, apiOrigin, epic12.account('approver'));
  await updateT1(page, apiOrigin, functionId, T1_V2_POINTS, T1_JUSTIFICATION);
  await useApiAs(page, apiOrigin, epic12.account('configurator'));
  const sent = await submitVersion(page, apiOrigin, functionId, V2_MESSAGE);
  await useApiAs(page, apiOrigin, epic12.account('approver'));
  await decideVersion(page, apiOrigin, functionId, sent.number, 'approval');
  await decideVersion(page, apiOrigin, functionId, sent.number, 'publication');
  return sent.number;
}

/** What the copy is made of when the flow starts at the roteiro 8: the function with its v1, the copy pinned to it and published, a batch of February 2026. */
export interface PublishedPair {
  copy: VersionsCopy;
  made: Componentized;
  /** The version of the copy that holds the component, and the batch that ended on it. */
  copyVersion: number;
  batch: Schemas['Execution'];
}

/** A copy componentized, its function published (v1), the instance pinned to it, the copy published and a batch of February 2026 run on it. */
export async function preparePublishedPair(page: Page, epic12: Epic12, name: string): Promise<PublishedPair> {
  const { copy, made } = await prepareComponentizedCopy(page, epic12, name);
  await pinInstance(page, copy, GROUP_ID, 1);
  const copyVersion = await publishSavedDraft(page, copy.apiOrigin, copy.id, 'Cópia com o componente (e2e)');
  const batch = await runBatchThroughApi(page, copy.apiOrigin, copy.id, copyVersion);
  return { copy, made, copyVersion, batch };
}

/**
 * The records the v2 changes (rule 4 of Multiplicador at 1.25), with the points before and after. In real mode they are the ones
 * of the backend's `expected_reprocessing.csv` (the lines of class `changed`, counted by hand: B277); in simulated mode, the ones the
 * epic 7 engine gives over the same campaign.
 */
export function rule4Changes(mode: Epic12['mode']): ChangedRecord[] {
  if (mode === 'simulated') return recordsChangedBy(V2_MULTIPLIER);
  const [, ...rows] = expectedReprocessingCsv().trim().split(/\r?\n/).map((line) => line.split(','));
  return rows
    .filter((row) => row[2] === 'changed')
    .map((row) => ({ key: { nota_id: row[0] ?? '', item_seq: row[1] ?? '' }, before: row[3] ?? '', after: row[4] ?? '' }));
}

// --- A function that fails inside ---------------------------------------------------------------------------------------------

/** The function's last block: its formula divides by `quantidade - 2`, so the records with 2 units fail inside it (`division_by_zero`). */
export const FAILING_BLOCK = 'calc_pontos';
const FAILING_SUFFIX = ' / (quantidade - 2)';

/** Writes the failing formula in the draft of the function through the API (the function has to keep its tests out: it would not pass them). */
export async function breakFunction(page: Page, apiOrigin: string, functionId: string): Promise<void> {
  const read = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${functionId}/draft`);
  expect(read.status, 'ler o rascunho da função').toBe(200);
  const draft = read.body as Schemas['Draft'];
  const change = (nodes: readonly Node[]): Node[] =>
    nodes.map((node) => {
      if (node.type === 'calculation' && node.id === FAILING_BLOCK) return { ...node, expression: `(${node.expression})${FAILING_SUFFIX}` };
      return node.type === 'group' ? { ...node, nodes: change(node.nodes) } : node;
    });
  const nodes = change(draft.definition.root.nodes);
  expect(JSON.stringify(nodes), `a função tem o bloco ${FAILING_BLOCK}`).toContain(FAILING_SUFFIX);
  const saved = await callApi(page, apiOrigin, 'PUT', `/v1/workflows/${functionId}/draft`, {
    revision: draft.revision,
    definition: { ...draft.definition, root: { ...draft.definition.root, nodes } },
  } satisfies Schemas['DraftUpdate']);
  expect(saved.status, `gravar a fórmula que falha (${String(saved.code)})`).toBe(200);
}

/** The error limit of the copy at 100%: the batch ends "Com erros" instead of being aborted by the records that fail. */
export async function allowAllErrors(page: Page, apiOrigin: string, workflowId: string): Promise<void> {
  const read = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${workflowId}/draft`);
  const draft = read.body as Schemas['Draft'];
  const saved = await callApi(page, apiOrigin, 'PUT', `/v1/workflows/${workflowId}/draft`, {
    revision: draft.revision,
    definition: { ...draft.definition, settings: { ...draft.definition.settings, error_limit_percent: '100' } },
  } satisfies Schemas['DraftUpdate']);
  expect(saved.status, `gravar o limite de erro (${String(saved.code)})`).toBe(200);
}

/**
 * A copy componentized whose function fails inside for the records of 2 units: the function (without tests) and the copy are
 * published, the copy pinned to the v1, and a batch of February 2026 ran on it (some records fail inside the component).
 */
export async function prepareFailingPair(page: Page, epic12: Epic12, name: string): Promise<PublishedPair> {
  const copy = await prepareComponentizeCopy(page, epic12, name);
  const made = await componentizeThroughApi(page, copy, `${GROUP_NAME} falha e2e ${name.split(' ').at(-1) ?? ''}`);
  await breakFunction(page, copy.apiOrigin, made.functionId);
  await publishSavedDraft(page, copy.apiOrigin, made.functionId, 'Pontuação que falha (e2e)');
  await pinInstance(page, copy, GROUP_ID, 1);
  await allowAllErrors(page, copy.apiOrigin, copy.id);
  const copyVersion = await publishSavedDraft(page, copy.apiOrigin, copy.id, 'Cópia com o componente que falha (e2e)');
  const batch = await runBatchThroughApi(page, copy.apiOrigin, copy.id, copyVersion);
  return { copy, made, copyVersion, batch };
}

// --- A batch workflow without the group, to insert the component ---------------------------------------------------------------

/** The calculated text variable of the batch workflow of Inserir componente: linking an input that feeds a Fonte to it gives the note. */
export const CALCULATED_TEXT = 'rotulo';

/**
 * A new batch workflow (made through the API, saved draft) with the campaign's batch source and its Fonte blocks and no group: the
 * "Pontuação" group is out, the output is empty and a Tabela de Decisão that gives `rotulo` (text, calculated) is in. Roteiro 11: the flow starts at
 * "Inserir componente". Its draft has no problems; the function it will use is published by `prepareComponentizedCopy`.
 */
export async function prepareBatchWithoutGroup(page: Page, epic12: Epic12, name: string): Promise<VersionsCopy> {
  expect(name, 'o nome do workflow leva " e2e " para ser reconhecido').toContain(' e2e ');
  const apiOrigin = await signInForApi(page, epic12.account('admin'));
  const sourceId = await workflowId(page, apiOrigin, SOURCE[epic12.mode]);
  const draft = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${sourceId}/draft`);
  expect(draft.status, `ler o rascunho de ${SOURCE[epic12.mode]}`).toBe(200);
  const created = await callApi(page, apiOrigin, 'POST', '/v1/workflows', { name, kind: 'batch' } satisfies Schemas['NewWorkflow']);
  expect(created.status, `criar o workflow pela API (${String(created.code)})`).toBe(201);
  const workflow = created.body as Schemas['Workflow'];
  trackCreatedWorkflow(page, apiOrigin, workflow.id);
  const source = (draft.body as Schemas['Draft']).definition;
  // A Tabela de Decisão with one rule that holds for every record: a Cálculo only gives a number (`output_type_mismatch`).
  const label: Node = {
    id: 'td_rotulo',
    type: 'decision_table',
    name: 'Rótulo',
    description: null,
    position: { x: 320, y: 0 },
    hit_policy: 'first',
    rounding_mode: null,
    error_policy: null,
    conditions: [{ expression: 'quantidade' }],
    results: [{ name: CALCULATED_TEXT, type: 'text', scale: null, default_value: null }],
    rules: [{ when: ['-'], then: ['"A"'] }],
  };
  const definition: Definition = {
    ...source,
    root: { ...source.root, nodes: [...source.root.nodes.filter((node) => node.id !== GROUP_ID), label], output: { fields: [] } },
  };
  const saved = await callApi(page, apiOrigin, 'PUT', `/v1/workflows/${workflow.id}/draft`, { revision: workflow.draft.revision, definition } satisfies Schemas['DraftUpdate']);
  expect(saved.status, `gravar o rascunho pela API (${String(saved.code)})`).toBe(200);
  expect((saved.body as Schemas['Draft']).problems, 'o rascunho sem o grupo não tem problema').toEqual([]);
  return { apiOrigin, id: workflow.id, name };
}

/** **Inserir componente** of the toolbar of the canvas (it sits beside Agrupar, outside the toolbar of the block tools). */
export const insertComponentButton = (page: Page) => page.locator('.fc-canvas-toolbar').getByRole('button', { name: 'Inserir componente', exact: true });
