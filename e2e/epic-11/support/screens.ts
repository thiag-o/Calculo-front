// Actions and locators of the epic 11 screens (the panel of a reprocessing with the diff and the band of the confirmation, the
// dialogs Reprocessar, Reprocessar falhas and Ignorar com justificativa, the Depurar screen, the bell, "Precisa de você", the
// path and the search of Ctrl K), by what the user sees, and the preparation of the copies each flow works on: a copy of the
// "Campanha de referência — versões" with a batch of February 2026 on its v1 (and the v2 published by the helper), a copy of
// the "— falhas" and, in real mode, a copy of the "— orçamento" with a new state. The ones of the editor, of the panel and of
// the versions are in e2e/epic-4 to e2e/epic-10.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Locator, Page } from '@playwright/test';
import { callApi } from '../../epic-2/support/screens';
import { signInForApi } from '../../epic-4/support/screens';
import { trackCreatedWorkflow } from '../../epic-5/support/created-workflows';
import { workflowId } from '../../epic-6/support/screens';
import { DATA_MONTH } from '../../epic-7/support/campaign';
import { REAL_RUN_TIMEOUT } from '../../epic-7/support/screens';
import { decideVersion, prepareVersionsCopy, setMultiplier, submitVersion, updateT1, useApiAs, type VersionsCopy } from '../../epic-10/support/screens';
import type { Schemas } from '../../support/contract';
import { CORRECTED_FILE_NAME, FAILURES_WORKFLOW, correctedFactorsSheet } from '../../support/failures-campaign';
import { BUDGET_WORKFLOW, fixedBudgetState, pointingTo } from '../../epic-9/support/campaign';
import { publishFirstVersion } from '../../support/published-version';
import { T1_JUSTIFICATION, T1_V2_POINTS, V2_MESSAGE, V2_MULTIPLIER } from '../../support/versions-campaign';
import { expect, type Epic11 } from './fixtures';

type Definition = Schemas['WorkflowDefinition'];
type Execution = Schemas['Execution'];

// --- Preparation -------------------------------------------------------------------------------------------------------------

/** The statuses an execution ends in (`awaiting_confirmation` waits for a person: the end of a reprocessing that ran). */
const SETTLED: ReadonlySet<Execution['status']> = new Set(['completed', 'completed_with_errors', 'aborted', 'cancelled', 'awaiting_confirmation']);

/** Reads an execution through the API until it settles (in simulated mode it already did); returns it. */
export async function settledExecution(page: Page, apiOrigin: string, id: string, timeout = REAL_RUN_TIMEOUT): Promise<Execution> {
  let last: Execution | null = null;
  await expect
    .poll(
      async () => {
        const read = await callApi(page, apiOrigin, 'GET', `/v1/executions/${id}`);
        last = read.status === 200 ? (read.body as Execution) : null;
        return last?.status ?? 'unread';
      },
      { message: `a execução ${id} terminar`, timeout, intervals: [500, 1_000, 2_000] },
    )
    .toMatch(new RegExp(`^(${[...SETTLED].join('|')})$`));
  return last!;
}

/** Runs "Executar lote" of February 2026 on the published version of a workflow through the API and waits for its end. */
export async function runBatchThroughApi(page: Page, apiOrigin: string, id: string, version: number): Promise<Execution> {
  const triggered = await callApi(page, apiOrigin, 'POST', `/v1/workflows/${id}/executions`, {
    version,
    parameters: { periodo: DATA_MONTH },
    confirm_overlap: true,
  } satisfies Schemas['NewExecution']);
  expect(triggered.status, `executar o lote da v${String(version)} (${String(triggered.code)})`).toBe(202);
  return settledExecution(page, apiOrigin, (triggered.body as Execution).id);
}

/**
 * The roteiro up to the v2 published, through the API, on a copy that already has its v1: the Configurador changes the
 * multiplier of PE to 1.25, the Aprovador changes T1 with the justification, the Configurador sends the v2 and the Aprovador
 * approves and publishes it (the roteiro of the epic 10). Ends with the Aprovador's API session.
 */
export async function publishV2(page: Page, epic11: Epic11, copy: VersionsCopy): Promise<void> {
  await useApiAs(page, copy.apiOrigin, epic11.account('configurator'));
  await setMultiplier(page, copy.apiOrigin, copy.id, V2_MULTIPLIER);
  await useApiAs(page, copy.apiOrigin, epic11.account('approver'));
  await updateT1(page, copy.apiOrigin, copy.id, T1_V2_POINTS, T1_JUSTIFICATION);
  await sendAndPublishV2(page, epic11, copy);
}

/** The Configurador sends the draft as the v2 and the Aprovador approves and publishes it (through the API). */
async function sendAndPublishV2(page: Page, epic11: Epic11, copy: Pick<VersionsCopy, 'apiOrigin' | 'id'>): Promise<void> {
  await useApiAs(page, copy.apiOrigin, epic11.account('configurator'));
  await submitVersion(page, copy.apiOrigin, copy.id, V2_MESSAGE);
  await useApiAs(page, copy.apiOrigin, epic11.account('approver'));
  await decideVersion(page, copy.apiOrigin, copy.id, 2, 'approval');
  await decideVersion(page, copy.apiOrigin, copy.id, 2, 'publication');
}

/**
 * Real mode: a copy of the "Campanha de referência — orçamento" with a new state `stateName` fixed at 2.500,00 (global plan,
 * epic 11, roteiro 14), its v1 published and a batch of February 2026 on it; then the v2 with the multiplier of rule 4 at 1.25,
 * published (the copy has no tests). As `copyWithNewState` of the epic 9, made by the Admin through the API: a workflow with a
 * state is not deleted, so the copy stays, with " e2e " in its name.
 */
export async function budgetCopyWithReprocessableBatch(page: Page, epic11: Epic11, name: string, stateName: string): Promise<{ copy: VersionsCopy; state: Schemas['State']; origin: Execution }> {
  expect(name, 'o nome da cópia leva " e2e " para ser reconhecida').toContain(' e2e ');
  const apiOrigin = await signInForApi(page, epic11.account('admin'));
  const sourceId = await workflowId(page, apiOrigin, BUDGET_WORKFLOW);
  const draft = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${sourceId}/draft`);
  expect(draft.status, `ler o rascunho de ${BUDGET_WORKFLOW}`).toBe(200);
  const created = await callApi(page, apiOrigin, 'POST', '/v1/workflows', { name, kind: 'batch' } satisfies Schemas['NewWorkflow']);
  expect(created.status, `criar o workflow pela API (${String(created.code)})`).toBe(201);
  const workflow = created.body as Schemas['Workflow'];
  // Tracked at once: removed at the end if nothing kept it (with a version or a state it stays, as the fixture accepts).
  trackCreatedWorkflow(page, apiOrigin, workflow.id);
  const made = await callApi(page, apiOrigin, 'POST', `/v1/workflows/${workflow.id}/states`, fixedBudgetState(stateName, BUDGET_INITIAL_VALUE));
  expect(made.status, `criar o estado ${stateName} pela API (${String(made.code)})`).toBe(201);
  const state = made.body as Schemas['State'];
  const definition = pointingTo(state.id)((draft.body as Schemas['Draft']).definition);
  const saved = await callApi(page, apiOrigin, 'PUT', `/v1/workflows/${workflow.id}/draft`, { revision: workflow.draft.revision, definition } satisfies Schemas['DraftUpdate']);
  expect(saved.status, `gravar o rascunho pela API (${String(saved.code)})`).toBe(200);
  await publishFirstVersion(page, apiOrigin, workflow.id);
  const copy = { apiOrigin, id: workflow.id, name };
  const origin = await runBatchThroughApi(page, apiOrigin, workflow.id, 1);
  await useApiAs(page, apiOrigin, epic11.account('configurator'));
  await setMultiplier(page, apiOrigin, workflow.id, V2_MULTIPLIER);
  await sendAndPublishV2(page, epic11, copy);
  return { copy, state, origin };
}

/** The initial value of the state of the budget copy (roteiro 14). */
export const BUDGET_INITIAL_VALUE = '2500.00';

/** A copy of the "— versões" with its v1 and a batch of February 2026 that ended on it (through the API, by the Admin). */
export async function versionsCopyWithBatch(page: Page, epic11: Epic11, name: string): Promise<{ copy: VersionsCopy; origin: Execution }> {
  const copy = await prepareVersionsCopy(page, epic11, name);
  const origin = await runBatchThroughApi(page, copy.apiOrigin, copy.id, 1);
  return { copy, origin };
}

/**
 * A copy of the "Campanha de referência — falhas" of `prepare-local` (its definition, which reads the Excel with the repeated
 * category, and the error limit of 50%) in a new workflow `name`, with its v1 published, made by the Admin through the API: the
 * flows ignore and retry on it, so the workflow of `prepare-local` stays as it is (global plan, epic 11). `change` adjusts the
 * definition (the minimal trace). Signs the Admin in; returns where the copy is.
 */
export async function prepareFailuresCopy(page: Page, epic11: Epic11, name: string, change?: (definition: Definition) => Definition): Promise<VersionsCopy> {
  expect(name, 'o nome da cópia leva " e2e " para ser reconhecida').toContain(' e2e ');
  const apiOrigin = await signInForApi(page, epic11.account('admin'));
  const sourceId = await workflowId(page, apiOrigin, FAILURES_WORKFLOW);
  const draft = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${sourceId}/draft`);
  expect(draft.status, `ler o rascunho de ${FAILURES_WORKFLOW}`).toBe(200);
  const created = await callApi(page, apiOrigin, 'POST', '/v1/workflows', { name, kind: 'batch' } satisfies Schemas['NewWorkflow']);
  expect(created.status, `criar o workflow pela API (${String(created.code)})`).toBe(201);
  const workflow = created.body as Schemas['Workflow'];
  try {
    const definition = (change ?? ((each: Definition) => each))((draft.body as Schemas['Draft']).definition);
    const saved = await callApi(page, apiOrigin, 'PUT', `/v1/workflows/${workflow.id}/draft`, { revision: workflow.draft.revision, definition } satisfies Schemas['DraftUpdate']);
    expect(saved.status, `gravar o rascunho pela API (${String(saved.code)})`).toBe(200);
    await publishFirstVersion(page, apiOrigin, workflow.id);
  } catch (error) {
    trackCreatedWorkflow(page, apiOrigin, workflow.id);
    throw error;
  }
  return { apiOrigin, id: workflow.id, name };
}

/** A copy of the "— falhas" with a batch of February 2026 that ended with errors in `fator`. */
export async function failuresCopyWithBatch(page: Page, epic11: Epic11, name: string, change?: (definition: Definition) => Definition): Promise<{ copy: VersionsCopy; origin: Execution }> {
  const copy = await prepareFailuresCopy(page, epic11, name, change);
  const origin = await runBatchThroughApi(page, copy.apiOrigin, copy.id, 1);
  expect(origin.status, 'o lote do "— falhas" termina com erros').toBe('completed_with_errors');
  return { copy, origin };
}

/** The keys (`result_key`) of the records of an execution with the status `status`, through the API. */
export async function recordKeys(page: Page, apiOrigin: string, executionId: string, status: Schemas['ExecutionRecordStatus']): Promise<Schemas['ExecutionRecordSummary'][]> {
  const read = await callApi(page, apiOrigin, 'GET', `/v1/executions/${executionId}/records?status=${status}`);
  expect(read.status, `ler os registros ${status}`).toBe(200);
  return (read.body as Schemas['ExecutionRecordList']).items;
}

/** Reprocesses an execution through the API (all its keys, the published version); returns the reprocessing, settled. */
export async function reprocessThroughApi(page: Page, apiOrigin: string, executionId: string): Promise<Execution> {
  const created = await callApi(page, apiOrigin, 'POST', `/v1/executions/${executionId}/reprocessings`, {} satisfies Schemas['ReprocessingRequest']);
  expect(created.status, `reprocessar pela API (${String(created.code)})`).toBe(202);
  return settledExecution(page, apiOrigin, (created.body as Execution).id);
}

/** The backend's folder: FLUXO_BACKEND_DIR (worktree mode) or ../backend, as `pnpm generate:api`. */
function backendDir(): string {
  const configured = process.env.FLUXO_BACKEND_DIR?.trim();
  return configured ? resolve(configured) : resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'backend');
}

/** A file to choose in an input (`setInputFiles`). */
export interface ChosenFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * The corrected file of the failure retry: `fatores.xlsx` itself (global plan, epic 11). In real mode the backend's
 * `tests/fixtures/reference_campaign/fatores.xlsx`, read from FLUXO_BACKEND_DIR; in simulated mode a file of that name (the
 * simulation reads the sheet of the campaign, failures-campaign.ts).
 */
export function correctedFactorsFile(mode: Epic11['mode']): ChosenFile {
  if (mode === 'simulated') return { name: CORRECTED_FILE_NAME, mimeType: XLSX, buffer: Buffer.from(correctedFactorsSheet(), 'utf8') };
  const path = resolve(backendDir(), 'tests', 'fixtures', 'reference_campaign', CORRECTED_FILE_NAME);
  if (!existsSync(path)) throw new Error(`Modo real: o arquivo corrigido não existe em ${path}. Defina FLUXO_BACKEND_DIR com a pasta do back.`);
  return { name: CORRECTED_FILE_NAME, mimeType: XLSX, buffer: readFileSync(path) };
}

/**
 * The `expected_reprocessing.csv` of the backend (real mode, B277): the diff expected by key, one line per key in the order of the
 * batch (`nota_id`, `item_seq`, `class`, `pontos_antes`, `pontos_depois`), counted by hand. It is not the CSV of the period.
 */
export function expectedReprocessingCsv(): string {
  const path = resolve(backendDir(), 'tests', 'fixtures', 'reference_campaign', 'expected_reprocessing.csv');
  if (!existsSync(path)) throw new Error(`Modo real: o resultado esperado do reprocessamento não existe em ${path}. Defina FLUXO_BACKEND_DIR com a pasta do back.`);
  return readFileSync(path, 'utf8');
}

// --- The panel ---------------------------------------------------------------------------------------------------------------

/** The panel of an execution of the workflow `name` (its title is the workflow name). */
export const executionPanel = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

const STATUS_WORDS = /^(Na fila|Calculando|Aguardando decisão|Aguardando fonte|Aguardando estado|Aguardando confirmação|Entregue|Com erros|Abortada|Cancelada|Sem entrega)$/;

/** The status beside the title of the panel. */
export const panelStatus = (panel: Locator) => panel.locator('.fc-execution-subtitle').getByText(STATUS_WORDS);

/** Opens the panel of an execution by its address and waits for its title. */
export async function openExecution(page: Page, id: string, name: string): Promise<Locator> {
  await page.goto(`/executions/${id}`);
  const panel = executionPanel(page, name);
  await expect(panel).toBeVisible();
  return panel;
}

/** **Reprocessar** (the button of the panel, of the overlap note or of the dialog). */
export const reprocessButton = (scope: Page | Locator) => scope.getByRole('button', { name: 'Reprocessar', exact: true });

/** The dialog **Reprocessar**. */
export const reprocessDialog = (page: Page) => page.getByRole('dialog', { name: 'Reprocessar', exact: true });

/** The band of a reprocessing waiting for the confirmation ("Aguardando confirmação · confirme até 18/12 às 14:00"). */
export const awaitingBand = (page: Page) => page.getByText(/^Aguardando confirmação · confirme até \d{2}\/\d{2} às \d{2}:\d{2}$/);

/** The counts of the diff ("6 mudam", "42 iguais"…). */
export const diffSummary = (page: Page) => page.getByRole('group', { name: 'Resumo das diferenças', exact: true });

/**
 * A count in a text, with the border of the number: `countText('6 mudam')` matches "6 mudam" and not "16 mudam" nor
 * "1.006 mudam" (`toContainText` with a string would accept the end of a bigger number). Only the side of the number: the
 * text of an element joins its children without spaces ("9 registrosDepurar o primeiro").
 */
export function countText(text: string): RegExp {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\d.,])${escaped}`);
}

/** "6 mudam" / "1 muda", with the border of the number. */
export const changeCount = (count: number) => countText(`${String(count)} ${count === 1 ? 'muda' : 'mudam'}`);

/** A row of the list of the diff, of the record `key`, in the class `word` ("Muda", "Igual"…). */
export function diffRow(page: Page, key: { nota_id: string; item_seq: string }, word: string): Locator {
  return page.getByRole('row').filter({ hasText: new RegExp(`nota_id ${key.nota_id} · item_seq ${key.item_seq}(?!\\d)[\\s\\S]*${word}`) });
}

/** **Confirmar entrega** of the band, then the one of its dialog; waits for the dialog to close. */
export async function confirmDelivery(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Confirmar entrega', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: /^Entregar \d+ registros? com a revisão nova\?$/ });
  await dialog.getByRole('button', { name: 'Confirmar entrega', exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

/** The group of an error in "Erros agrupados" (`Fator da categoria`, `multiple_rows`). */
export const errorGroupsBox = (page: Page) => page.getByRole('region', { name: 'Erros agrupados', exact: true });

/** The dialog **Reprocessar falhas**. */
export const failureRetryDialog = (page: Page) => page.getByRole('dialog', { name: 'Reprocessar falhas', exact: true });

/** The modal **Ignorar com justificativa** ("Ignorar 3 registros com erro?"). */
export const dismissDialog = (page: Page) => page.getByRole('dialog', { name: /^Ignorar \d+ registros? com erro\?$/ });

/** The justification of the roteiro (global plan, epic 11, step 11). */
export const DISMISS_JUSTIFICATION = 'Item de teste, sem pontuação nesta campanha.';

/** Writes the justification in the open modal and sends it; waits for it to close. */
export async function sendDismissal(page: Page, justification: string = DISMISS_JUSTIFICATION): Promise<void> {
  const dialog = dismissDialog(page);
  await dialog.getByLabel('Justificativa').fill(justification);
  await dialog.getByRole('button', { name: 'Ignorar com justificativa', exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

/** The table of the records of the panel. */
export const recordsTable = (page: Page) => page.getByRole('table', { name: 'Registros da execução' });

/** The section **Ignorados** of the panel. */
export const dismissedSection = (page: Page) => page.getByRole('region', { name: 'Ignorados', exact: true });

// --- Depurar -----------------------------------------------------------------------------------------------------------------

/** The title of the Depurar screen ("Depurar o registro nota_id 1 · item_seq 1"). */
export const debugHeading = (page: Page) => page.getByRole('heading', { level: 1, name: /^Depurar o registro nota_id/ });

/** The side panel of the block selected on the Depurar screen. */
export const debugBlockPanel = (page: Page) => page.getByRole('complementary', { name: 'Bloco selecionado', exact: true });

/** **Anterior**, the position and **Próximo** in the error group. */
export const debugNavigation = (page: Page) => page.getByRole('group', { name: 'Registros do mesmo erro', exact: true });

// --- Bell, "Precisa de você", path and search --------------------------------------------------------------------------------

/** The bell ("Alertas, 2 não lidos"). */
export const bellButton = (page: Page) => page.getByRole('button', { name: /^Alertas/ });

/** The popover of the bell. */
export const alertsPopover = (page: Page) => page.getByRole('dialog', { name: 'Alertas', exact: true });

/** "Precisa de você" of the Início. */
export const needsYou = (page: Page) => page.getByRole('region', { name: 'Precisa de você', exact: true });

/** The path in the bar of the content. */
export const breadcrumb = (page: Page) => page.getByRole('navigation', { name: 'Caminho', exact: true });

/** The search of Ctrl K: the dialog and its field. */
export const searchDialog = (page: Page) => page.getByRole('dialog', { name: 'Buscar', exact: true });
export const searchField = (page: Page) => searchDialog(page).getByRole('combobox', { name: 'Buscar workflows, estados, datasets e telas', exact: true });
