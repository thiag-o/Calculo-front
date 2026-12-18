// Actions and locators of the epic 10 screens (the Testes tab of the editor, the Testes screen with the tests of the workflow,
// the screen of a version, Versões, Revisões, "Precisa de você", Descrição), by what the user sees, and the preparation of the
// copies each flow works on: a copy of the "Campanha de referência — versões" with its tests (the file of the client imported,
// the ones of the configurator written again) and its v1 published, plus the steps of the roteiro made straight through the
// API, by the person whose role takes them (the flows that start further along the roteiro). The ones of the editor, of the
// execution panel and of the bell are in e2e/epic-4 to e2e/epic-7.
import type { Locator, Page, Response } from '@playwright/test';
import { callApi, mainNavigation, type CallResult } from '../../epic-2/support/screens';
import { signInForApi } from '../../epic-4/support/screens';
import { trackCreatedWorkflow } from '../../epic-5/support/created-workflows';
import { escape } from '../../epic-5/support/screens';
import { workflowId } from '../../epic-6/support/screens';
import { openWorkflow } from '../../epic-7/support/screens';
import type { Schemas } from '../../support/contract';
import type { LoginCredentials } from '../../support/fixtures';
import { publishFirstVersion } from '../../support/published-version';
import { accountMenu, signIn, waitForSignIn } from '../../support/screens';
import {
  T1_JUSTIFICATION,
  T1_NAME,
  T1_V2_POINTS,
  TEST_FILE_NAME,
  V2_MESSAGE,
  V2_MULTIPLIER,
  VERSIONS_WORKFLOW,
  clientTestFile,
  withMultiplier,
} from '../../support/versions-campaign';
import { expect, type Epic10, type Epic10Account } from './fixtures';

type Definition = Schemas['WorkflowDefinition'];
type TestCase = Schemas['TestCase'];
type Version = Schemas['WorkflowVersion'];

// --- Sessions ----------------------------------------------------------------------------------------------------------------

/** Signs out whoever is on the page (through the account menu) and signs `to` in. */
export async function switchAccount(page: Page, epic10: Epic10, from: Epic10Account, to: Epic10Account): Promise<void> {
  // The editor takes the whole window: the account menu is on the other screens.
  if (!(await accountMenu(page, epic10.accountName(from)).isVisible())) await page.goto('/home');
  await accountMenu(page, epic10.accountName(from)).click();
  await page.getByRole('menuitem', { name: 'Sair', exact: true }).click();
  await waitForSignIn(page);
  await signIn(page, epic10.account(to));
}

/**
 * Replaces the session of the page's browser with the one of `credentials` (`POST /v1/session` from inside the page), for the
 * steps the API takes by another person. The screen is not reloaded: a flow that goes on by the screen signs in again.
 */
export async function useApiAs(page: Page, apiOrigin: string, credentials: LoginCredentials): Promise<void> {
  const status = await page.evaluate(
    async ({ url, body }) => {
      const response = await fetch(`${url}/v1/session`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return response.status;
    },
    { url: apiOrigin, body: credentials },
  );
  expect(status, `entrar pela API como ${credentials.email}`).toBe(200);
}

/** Signs out the session of the page's browser through the API, so that the next `signIn` opens the sign-in form. */
async function signOutThroughApi(page: Page, apiOrigin: string): Promise<void> {
  const result = await callApi(page, apiOrigin, 'DELETE', '/v1/session');
  expect([200, 204, 401], `sair pela API (${String(result.code)})`).toContain(result.status);
}

/** Leaves the API session of a preparation and signs `to` in by the screen. */
export async function signInAfterApi(page: Page, epic10: Epic10, apiOrigin: string, to: Epic10Account): Promise<void> {
  await signOutThroughApi(page, apiOrigin);
  await signIn(page, epic10.account(to));
}

// --- Preparation -------------------------------------------------------------------------------------------------------------

/** A copy of the "Campanha de referência — versões" made by `prepareVersionsCopy`. */
export interface VersionsCopy {
  apiOrigin: string;
  id: string;
  name: string;
}

/** Sends a file in the `file` part of a `multipart/form-data` body to `path`, with the page's session (cookie and CSRF). */
function postFile(page: Page, apiOrigin: string, path: string, fileName: string, text: string, type: string): Promise<CallResult> {
  return page.evaluate(
    async ({ url, fileName, text, type }): Promise<CallResult> => {
      const csrf = document.cookie
        .split(';')
        .map((pair) => pair.trim().split('='))
        .find(([name]) => name === 'fc_csrf')?.[1];
      const form = new FormData();
      form.append('file', new File([text], fileName, { type }));
      const response = await fetch(url, { method: 'POST', credentials: 'include', headers: csrf ? { 'X-CSRF-Token': csrf } : {}, body: form });
      const json: unknown = await response.json().catch(() => null);
      return { status: response.status, code: (json as { code?: unknown } | null)?.code, body: json };
    },
    { url: `${apiOrigin}${path}`, fileName, text, type },
  );
}

/** Imports a file of tests into a workflow (`POST …/test-cases/imports`), with the page's session. */
export function importTestFile(page: Page, apiOrigin: string, id: string, fileName: string, text: string): Promise<CallResult> {
  return postFile(page, apiOrigin, `/v1/workflows/${id}/test-cases/imports`, fileName, text, 'text/plain');
}

/** Uploads a reference file to a workflow (`POST …/reference-files`), with the page's session (the Configurador's step). */
export async function uploadReferenceFileThroughApi(page: Page, apiOrigin: string, id: string, fileName: string, text: string): Promise<void> {
  const sent = await postFile(page, apiOrigin, `/v1/workflows/${id}/reference-files`, fileName, text, 'text/csv');
  expect(sent.status, `enviar o arquivo de referência ${fileName} (${String(sent.code)})`).toBe(201);
}

/**
 * A copy of the "Campanha de referência — versões" in a new workflow `name`, made by the Admin through the API: its saved
 * draft (changed by `change`), the file of the tests of the client imported (`test_cases_versions.txt`: in real mode the
 * backend's), the tests of the configurator of the source written again, and its v1 published. Each flow works on its own,
 * so the order of the specs does not matter and the shared workflow stays as `prepare-local` left it. A copy with a version
 * is never deleted: `name` carries " e2e ". Signs the Admin in; returns where the copy is.
 */
export async function prepareVersionsCopy(page: Page, epic10: Epic10, name: string, change?: (definition: Definition) => Definition): Promise<VersionsCopy> {
  expect(name, 'o nome da cópia leva " e2e " para ser reconhecida').toContain(' e2e ');
  const apiOrigin = await signInForApi(page, epic10.account('admin'));
  const sourceId = await workflowId(page, apiOrigin, VERSIONS_WORKFLOW);
  const draft = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${sourceId}/draft`);
  expect(draft.status, `ler o rascunho de ${VERSIONS_WORKFLOW}`).toBe(200);
  const sourceTests = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${sourceId}/test-cases`);
  expect(sourceTests.status, `ler os testes de ${VERSIONS_WORKFLOW}`).toBe(200);

  const created = await callApi(page, apiOrigin, 'POST', '/v1/workflows', { name, kind: 'batch' } satisfies Schemas['NewWorkflow']);
  expect(created.status, `criar o workflow pela API (${String(created.code)})`).toBe(201);
  const workflow = created.body as Schemas['Workflow'];
  try {
    const definition = (change ?? ((each: Definition) => each))((draft.body as Schemas['Draft']).definition);
    const saved = await callApi(page, apiOrigin, 'PUT', `/v1/workflows/${workflow.id}/draft`, { revision: workflow.draft.revision, definition } satisfies Schemas['DraftUpdate']);
    expect(saved.status, `gravar o rascunho pela API (${String(saved.code)})`).toBe(200);
    const imported = await importTestFile(page, apiOrigin, workflow.id, TEST_FILE_NAME, clientTestFile(epic10.mode));
    expect(imported.status, `importar os testes do cliente (${String(imported.code)})`).toBe(201);
    for (const test of (sourceTests.body as Schemas['TestCaseList']).items.filter((each) => each.origin === 'configurator')) {
      const written = await callApi(page, apiOrigin, 'POST', `/v1/workflows/${workflow.id}/test-cases`, { name: test.name, line: test.line } satisfies Schemas['NewTestCase']);
      expect(written.status, `escrever o teste ${test.name} (${String(written.code)})`).toBe(201);
    }
    await publishFirstVersion(page, apiOrigin, workflow.id);
  } catch (error) {
    trackCreatedWorkflow(page, apiOrigin, workflow.id);
    throw error;
  }
  return { apiOrigin, id: workflow.id, name };
}

/** The tests of a workflow as the API has them now. */
export async function readTests(page: Page, apiOrigin: string, id: string): Promise<TestCase[]> {
  const read = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${id}/test-cases`);
  expect(read.status, 'ler os testes').toBe(200);
  return (read.body as Schemas['TestCaseList']).items;
}

/** The versions of a workflow as the API has them now, newest first. */
export async function readVersions(page: Page, apiOrigin: string, id: string): Promise<Version[]> {
  const read = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${id}/versions`);
  expect(read.status, 'ler as versões').toBe(200);
  return (read.body as Schemas['WorkflowVersionList']).items;
}

/** Saves the draft with the multiplier of rule 4 of Multiplicador changed (the Configurador's step 2, through the API). */
export async function setMultiplier(page: Page, apiOrigin: string, id: string, multiplier: string): Promise<void> {
  const draft = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${id}/draft`);
  const current = draft.body as Schemas['Draft'];
  const saved = await callApi(page, apiOrigin, 'PUT', `/v1/workflows/${id}/draft`, { revision: current.revision, definition: withMultiplier(current.definition, multiplier) });
  expect(saved.status, `gravar o multiplicador ${multiplier} (${String(saved.code)})`).toBe(200);
}

/** Changes the expected `pontos` of T1 with the justification (the Aprovador's step 4, through the API). */
export async function updateT1(page: Page, apiOrigin: string, id: string, points: string, justification: string): Promise<void> {
  const t1 = (await readTests(page, apiOrigin, id)).find((test) => test.name === T1_NAME);
  expect(t1, `o teste ${T1_NAME}`).toBeDefined();
  const line = t1!.line.replace(/pontos = [\d.]+/, `pontos = ${points}`);
  const body: Schemas['TestCaseUpdate'] = { expected_revision: t1!.revision, name: t1!.name, line, justification };
  const saved = await callApi(page, apiOrigin, 'PUT', `/v1/workflows/${id}/test-cases/${t1!.id}`, body);
  expect(saved.status, `alterar ${T1_NAME} (${String(saved.code)})`).toBe(200);
}

/** Sends the saved draft for review with `message` (the Configurador's step 6, through the API); returns the version. */
export async function submitVersion(page: Page, apiOrigin: string, id: string, message: string): Promise<Version> {
  const read = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${id}`);
  const { draft } = read.body as Schemas['Workflow'];
  const sent = await callApi(page, apiOrigin, 'POST', `/v1/workflows/${id}/versions`, { revision: draft.revision, message } satisfies Schemas['NewWorkflowVersion']);
  expect(sent.status, `enviar para revisão (${String(sent.code)})`).toBe(201);
  return sent.body as Version;
}

/** Approves (`approval`), publishes (`publication`) or returns (`return`, with the reason) a version through the API. */
export async function decideVersion(page: Page, apiOrigin: string, id: string, number: number, decision: 'approval' | 'publication' | 'return', reason?: string): Promise<void> {
  const body = decision === 'return' ? ({ reason: reason ?? '' } satisfies Schemas['VersionReturn']) : undefined;
  const result = await callApi(page, apiOrigin, 'POST', `/v1/workflows/${id}/versions/${String(number)}/${decision}`, body);
  expect(result.status, `${decision} da v${String(number)} (${String(result.code)})`).toBe(200);
}

/**
 * The roteiro up to the v2 through the API, on a new copy (`prepareVersionsCopy`): the Configurador saves the multiplier of PE
 * 1.25 (and uploads `reference`, when given), the Aprovador changes T1 with the justification, the Configurador sends the v2
 * with its message; with `publish`, the Aprovador approves and publishes it. The page ends with the API session of the last
 * person: the flow signs in by the screen with `signInAfterApi`.
 */
export async function prepareVersion2(
  page: Page,
  epic10: Epic10,
  name: string,
  options: { publish?: boolean; reference?: { name: string; text: string } } = {},
): Promise<VersionsCopy> {
  const copy = await prepareVersionsCopy(page, epic10, name);
  await useApiAs(page, copy.apiOrigin, epic10.account('configurator'));
  if (options.reference) await uploadReferenceFileThroughApi(page, copy.apiOrigin, copy.id, options.reference.name, options.reference.text);
  await setMultiplier(page, copy.apiOrigin, copy.id, V2_MULTIPLIER);
  await useApiAs(page, copy.apiOrigin, epic10.account('approver'));
  await updateT1(page, copy.apiOrigin, copy.id, T1_V2_POINTS, T1_JUSTIFICATION);
  await useApiAs(page, copy.apiOrigin, epic10.account('configurator'));
  await submitVersion(page, copy.apiOrigin, copy.id, V2_MESSAGE);
  if (options.publish) {
    await useApiAs(page, copy.apiOrigin, epic10.account('approver'));
    await decideVersion(page, copy.apiOrigin, copy.id, 2, 'approval');
    await decideVersion(page, copy.apiOrigin, copy.id, 2, 'publication');
  }
  return copy;
}

// --- Navigation --------------------------------------------------------------------------------------------------------------

/** A link of the sidebar (the workflow menu inside a workflow). */
export const menuLink = (page: Page, name: string) => mainNavigation(page).getByRole('link', { name, exact: true });

/** Opens an item of the workflow menu (Versões, Testes, Descrição, Execuções) from anywhere. */
export async function openWorkflowItem(page: Page, name: string, item: 'Versões' | 'Testes' | 'Descrição' | 'Execuções'): Promise<void> {
  await openWorkflow(page, name);
  await menuLink(page, item).click();
}

/** Opens the screen of a version by its address. */
export async function openVersion(page: Page, id: string, number: number): Promise<void> {
  await page.goto(`/workflows/${id}/versions/${String(number)}`);
  await expect(versionHeading(page, number)).toBeVisible();
}

// --- The tests ---------------------------------------------------------------------------------------------------------------

/** The panel of the tests (the Testes tab of the editor and the screen of a version). */
export const testRunPanel = (page: Page) => page.getByRole('region', { name: 'Testes do workflow', exact: true });

/** A test in the results of a run, by its name. */
export const testResult = (page: Page, name: string) =>
  testRunPanel(page).getByRole('list', { name: 'Resultado de cada teste', exact: true }).getByRole('listitem').filter({ hasText: name }).first();

/** The grid of expected against obtained of a test that did not pass. */
export const expectedGrid = (page: Page, name: string) => page.getByRole('table', { name: `Esperado e obtido do teste ${name}`, exact: true });

/** "Rodar testes" of the editor bar, then the Testes tab of the bottom panel. */
export async function runTestsInEditor(page: Page): Promise<Response> {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && /\/draft\/test-runs$/.test(new URL(r.url()).pathname)),
    page.getByRole('button', { name: 'Rodar testes', exact: true }).click(),
  ]);
  await page.getByRole('tablist', { name: 'Painel inferior' }).getByRole('tab', { name: /^Testes/ }).click();
  return response;
}

/** The actions menu of a test of the Testes screen. */
export async function openTestMenu(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: `Mais ações para o teste ${name}`, exact: true }).click();
}

/** The list of the tests of the workflow on the Testes screen. */
export const testsList = (page: Page) => page.getByRole('list', { name: 'Testes do workflow', exact: true });

/** A test of the Testes screen, by its name. */
export const testRow = (page: Page, name: string) => testsList(page).getByRole('listitem').filter({ has: page.getByRole('button', { name: `Mais ações para o teste ${name}`, exact: true }) });

/** The drawer of the history of a test. */
export const historyDrawer = (page: Page) => page.getByRole('dialog', { name: 'Histórico do teste', exact: true });

// --- The version -------------------------------------------------------------------------------------------------------------

/** The title of the screen of a version ("Versão 2"). */
export const versionHeading = (page: Page, number: number) => page.getByRole('heading', { level: 1, name: `Versão ${String(number)}`, exact: true });

/** A section of the screen of a version: Testes, O que muda, Calcular. */
export const versionSection = (page: Page, title: 'Testes' | 'O que muda' | 'Calcular') => page.getByRole('region', { name: title, exact: true });

/** The sentence of a change in the diff, inside its section of the description ("Decisões e cálculos, em ordem"). */
export const diffChange = (page: Page, sentence: string) =>
  versionSection(page, 'O que muda').getByRole('region', { name: 'Decisões e cálculos, em ordem', exact: true }).getByRole('listitem').filter({ hasText: sentence });

/** A test in "Testes que mudaram", by its name. */
export const changedTest = (page: Page, name: string) =>
  versionSection(page, 'O que muda').getByRole('region', { name: 'Testes que mudaram', exact: true }).getByRole('listitem').filter({ hasText: name });

/** The pair "label / value" of the details of a version (Enviada por, Motivo da devolução, Substituída…). */
export function versionDetail(page: Page, label: string): Locator {
  return page.getByRole('term').filter({ hasText: new RegExp(`^${escape(label)}$`) }).locator('xpath=following-sibling::*[1]');
}

/** A row of "Todas as versões" (Versões), by its number: the button "v2 Ajusta multiplicador… Publicada 5 de 5 testes passando". */
export const versionRow = (page: Page, number: number) =>
  page.getByRole('region', { name: 'Todas as versões', exact: true }).getByRole('button', { name: new RegExp(`^v${String(number)} `) });
