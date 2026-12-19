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
import { importTestFile, type VersionsCopy } from '../../epic-10/support/screens';
import type { Schemas } from '../../support/contract';
import { publishFirstVersion, publishSavedDraft } from '../../support/published-version';
import { TEST_FILE_NAME, VERSIONS_WORKFLOW, clientTestFile } from '../../support/versions-campaign';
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
