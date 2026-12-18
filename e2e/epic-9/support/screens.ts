// Actions and locators of the epic 9 screens (the Estado block in the editor, the panel with the application of the state, the
// Estados screens with the statement, the adjustment and the cascade), by what the user sees, and the preparation of the
// copies each flow runs on (a copy of a workflow of `prepare-local` with a new state of its own). The ones of the editor, of
// the panel and of the Testes screen are in e2e/epic-4 to e2e/epic-8.
import type { Locator, Page, Response } from '@playwright/test';
import { callApi, mainNavigation } from '../../epic-2/support/screens';
import { layers, properties, signInForApi } from '../../epic-4/support/screens';
import { trackCreatedWorkflow } from '../../epic-5/support/created-workflows';
import { escape } from '../../epic-5/support/screens';
import { csvRows, downloadCsv, workflowId } from '../../epic-6/support/screens';
import { executionPanel, openTriggerFor, openWorkflow, REAL_RUN_TIMEOUT, triggerConfirmingOverlap } from '../../epic-7/support/screens';
import type { Schemas } from '../../support/contract';
import { publishFirstVersion } from '../../support/published-version';
import { pointingTo } from './campaign';
import { expect, type Epic9 } from './fixtures';

type Definition = Schemas['WorkflowDefinition'];
type Execution = Schemas['Execution'];

// --- Preparation ---------------------------------------------------------------------------------------------------------

/** A copy made by `copyWithNewState`: where it is and the state it applies. */
export interface StateCopy {
  apiOrigin: string;
  workflowId: string;
  state: Schemas['State'];
}

export interface CopyOptions {
  /** The initial value of the new state; by default, the one of the state of the workflow copied. */
  initialValue?: Schemas['StateInitialValue'];
  /** A change of the definition (the error limit of the abort flow). */
  change?: (definition: Definition) => Definition;
}

/**
 * A copy of `from` (a workflow of `prepare-local` with an Estado block) in a new workflow `name`, with a new state `stateName`
 * like the one of `from` (the same type, key and, by default, initial value), created by the Admin through the API
 * (`POST /v1/workflows/{id}/states`): the flows that run a batch, adjust or simulate work on it, so their result does not
 * depend on the order of the specs nor on what another run already used, and never meets the overlap of another flow (E7-6).
 * In real mode the copy stays (a workflow with a state is not deleted): `name` carries " e2e ". Signs the Admin in.
 */
export async function copyWithNewState(page: Page, epic9: Epic9, from: string, name: string, stateName: string, options: CopyOptions = {}): Promise<StateCopy> {
  expect(name, 'o nome da cópia leva " e2e " para ser reconhecida').toContain(' e2e ');
  const apiOrigin = await signInForApi(page, epic9.account('admin'));
  const sourceId = await workflowId(page, apiOrigin, from);
  const draft = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${sourceId}/draft`);
  expect(draft.status, `ler o rascunho de ${from}`).toBe(200);
  const states = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${sourceId}/states`);
  expect(states.status, `ler os estados de ${from}`).toBe(200);
  const model = (states.body as Schemas['StateDefinitionList']).items[0];
  expect(model, `o estado de ${from}`).toBeDefined();

  const created = await callApi(page, apiOrigin, 'POST', '/v1/workflows', { name, kind: 'batch' } satisfies Schemas['NewWorkflow']);
  expect(created.status, `criar o workflow pela API (${String(created.code)})`).toBe(201);
  const workflow = created.body as Schemas['Workflow'];
  trackCreatedWorkflow(page, apiOrigin, workflow.id);
  const body: Schemas['NewState'] = {
    name: stateName,
    description: model!.description,
    value_type: model!.value_type,
    scale: model!.scale,
    key: model!.key,
    initial_value: options.initialValue ?? model!.initial_value,
  };
  const state = await callApi(page, apiOrigin, 'POST', `/v1/workflows/${workflow.id}/states`, body);
  expect(state.status, `criar o estado ${stateName} pela API (${String(state.code)})`).toBe(201);
  const newState = state.body as Schemas['State'];
  const definition = (options.change ?? ((each: Definition) => each))(pointingTo(newState.id)((draft.body as Schemas['Draft']).definition));
  const saved = await callApi(page, apiOrigin, 'PUT', `/v1/workflows/${workflow.id}/draft`, { revision: workflow.draft.revision, definition } satisfies Schemas['DraftUpdate']);
  expect(saved.status, `gravar o rascunho pela API (${String(saved.code)})`).toBe(200);
  expect((saved.body as Schemas['Draft']).problems, 'a cópia não tem problemas').toEqual([]);
  // Epic 10: the batch runs only the published version, so the copy has its v1 before any batch.
  await publishFirstVersion(page, apiOrigin, workflow.id);
  return { apiOrigin, workflowId: workflow.id, state: newState };
}

// --- The editor ----------------------------------------------------------------------------------------------------------

/** The bar of the tools of the canvas ("Incluir bloco"). */
export const canvasToolbar = (page: Page) => page.getByRole('toolbar', { name: 'Incluir bloco' });

/** An Estado block on the canvas: "Orçamento, Estado". */
export const stateBlock = (page: Page, name: string) => page.getByRole('region', { name: 'Canvas', exact: true }).getByRole('group', { name: new RegExp(`^${escape(name)}, Estado`) });

/** An Estado block in the layers: "Orçamento , Estado". */
export const stateLayer = (page: Page, name: string) => layers(page).getByRole('treeitem', { name: new RegExp(`^${escape(name)} , Estado`) });

/** The properties of the selected Estado block. */
export const stateProperties = (page: Page) => properties(page).getByRole('region', { name: 'Estado', exact: true });

/** The rule of the block (Monaco), by the block name. */
export const ruleField = (page: Page, block: string) => properties(page).getByRole('textbox', { name: `Regra de atualização de ${block}`, exact: true });

/** The formula of an output of the block (Monaco), by the output name. */
export const outputField = (page: Page, output: string) => properties(page).getByRole('textbox', { name: `Fórmula de ${output}`, exact: true });

/** The suggestion list of a formula (Monaco's suggest widget; the items are found by their label, e2e/epic-8/where-problems.spec.ts). */
export const suggestions = (page: Page) => page.getByRole('listbox');
export const suggestion = (page: Page, name: string) => suggestions(page).getByLabel(new RegExp(`^${escape(name)} `));

/** The line of an Estado block in the preview: "Orçamento da campanha: começa em … · termina em … · 48 registros aplicados". */
export const previewStateLine = (page: Page, stateName: string) =>
  page.getByRole('region', { name: 'Prévia', exact: true }).getByRole('listitem').filter({ hasText: `${stateName}:` }).last();

// --- The execution panel -------------------------------------------------------------------------------------------------

/** The panel status as the screen says it, with the two statuses of epic 9 (E9-26). */
export type StatusLabel = 'Na fila' | 'Calculando' | 'Aguardando estado' | 'Aguardando decisão' | 'Entregue' | 'Com erros' | 'Abortada' | 'Cancelada';

const STATUS_WORDS = /^(Na fila|Calculando|Aguardando estado|Aguardando decisão|Aguardando fonte|Entregue|Com erros|Abortada|Cancelada|Sem entrega)$/;

/** The status beside the title of the panel. */
export const panelStatus = (panel: Locator) => panel.locator('.fc-execution-subtitle').getByText(STATUS_WORDS);

/** Waits for the panel to show `status` (simulated: at the next refresh, 2 s; real: the backend's worker gets there alone). */
export async function expectStatus(epic9: Epic9, panel: Locator, status: StatusLabel): Promise<void> {
  await expect(panelStatus(panel)).toHaveText(status, { timeout: epic9.mode === 'real' ? REAL_RUN_TIMEOUT : 10_000 });
}

/** The "Estado" section of the panel. */
export const stateSection = (page: Page) => page.getByRole('region', { name: 'Estado', exact: true });

/** The phase "Aplicação do estado" (or another one) and its state. */
export const phase = (page: Page, label: 'Cálculo' | 'Aplicação do estado' | 'Entrega' | 'Comparação') =>
  page.getByRole('region', { name: 'Fases', exact: true }).getByRole('listitem').filter({ hasText: label });

/** The note of an execution that waits for the lock: "Aguardando a execução 3f2a1c terminar de aplicar o estado …". */
export const waitNote = (page: Page) => page.getByText(/^Aguardando a execução /);

/**
 * "Executar lote" of the workflow `name` with February 2026, confirming the overlap when the scope was already delivered; the
 * panel opens. Returns the execution created and its panel.
 */
export async function triggerBatch(page: Page, name: string): Promise<{ execution: Execution; panel: Locator }> {
  await openWorkflow(page, name);
  await openTriggerFor(page);
  const execution = await triggerConfirmingOverlap(page);
  return { execution, panel: executionPanel(page, name) };
}

/** "Executar lote" and the run to its end ("Com erros": the 2 records without a product of the campaign). */
export async function runBatch(page: Page, epic9: Epic9, name: string): Promise<{ execution: Execution; panel: Locator }> {
  const run = await triggerBatch(page, name);
  epic9.worker?.finish(run.execution.id);
  await expectStatus(epic9, run.panel, 'Com erros');
  return run;
}

/** The CSV of the panel as rows by column name (the header apart). */
export async function csvByColumn(page: Page, panel: Locator): Promise<Record<string, string>[]> {
  const { text } = await downloadCsv(page, panel);
  const [header = [], ...rows] = csvRows(text);
  return rows.map((row) => Object.fromEntries(header.map((name, index) => [name, row[index] ?? ''])));
}

/** The line of the CSV of a record. */
export function csvLine(rows: readonly Record<string, string>[], key: { nota_id: string; item_seq: string }): Record<string, string> | undefined {
  return rows.find((row) => row.nota_id === key.nota_id && row.item_seq === key.item_seq);
}

/** The execution as the API has it now (real mode: what the backend's worker did). */
export async function readExecution(page: Page, apiOrigin: string, id: string): Promise<Execution> {
  const read = await callApi(page, apiOrigin, 'GET', `/v1/executions/${id}`);
  expect(read.status, `ler a execução ${id}`).toBe(200);
  return read.body as Execution;
}

// --- Estados -------------------------------------------------------------------------------------------------------------

/** The item Estados of the menu. */
export const statesLink = (page: Page) => mainNavigation(page).getByRole('link', { name: 'Estados', exact: true });

/** The list of the states of the tenant. */
export const statesTable = (page: Page) => page.getByRole('table', { name: 'Estados do tenant', exact: true });

/** The row of a state in the list. */
export const stateRow = (page: Page, name: string) => statesTable(page).getByRole('row').filter({ hasText: name });

/** Opens Estados from the menu. */
export async function openStates(page: Page): Promise<void> {
  await statesLink(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Estados', exact: true })).toBeVisible();
}

/** Opens the screen of the state `name` from the list (filtered by its name). */
export async function openState(page: Page, name: string): Promise<void> {
  await openStates(page);
  await page.getByRole('searchbox', { name: 'Filtrar por nome', exact: true }).fill(name);
  await stateRow(page, name).getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
}

/** The boxes of the screen of a state. */
export const currentValueBox = (page: Page) => page.getByRole('region', { name: 'Valor atual', exact: true });
export const initialValueBox = (page: Page) => page.getByRole('region', { name: 'Valor inicial', exact: true });

/** The statement and its data rows (the header row apart). */
export const statementTable = (page: Page) => page.getByRole('table', { name: 'Extrato', exact: true });
export const statementRows = (page: Page) => statementTable(page).getByRole('rowgroup').last().getByRole('row');

/** The line of the statement of a version. */
export const statementLine = (page: Page, version: number) =>
  statementRows(page).filter({ has: page.getByRole('cell', { name: new RegExp(`^${version.toLocaleString('pt-BR')}( \\(nova\\))?$`) }) });

/** The values by key of a state by key, and the row of one key. */
export const valuesTable = (page: Page) => page.getByRole('table', { name: 'Valores por chave', exact: true });
export const valueRow = (page: Page, key: string) => valuesTable(page).getByRole('row').filter({ has: page.locator(`xpath=./*[1][normalize-space()="${key}"]`) });

/** The modal "Ajustar valor". */
export const adjustDialog = (page: Page) => page.getByRole('dialog', { name: 'Ajustar valor' });

/** Fills the modal "Ajustar valor" (it must be open) and sends it; returns the `POST …/adjustments` response. */
export async function sendAdjustment(page: Page, value: string, reason: string): Promise<Response> {
  const dialog = adjustDialog(page);
  await dialog.getByRole('textbox', { name: 'Novo valor', exact: true }).fill(value);
  await dialog.getByRole('textbox', { name: 'Motivo', exact: true }).fill(reason);
  return submitAdjustment(page);
}

/** "Ajustar valor" of the open modal; returns the `POST …/adjustments` response. */
export async function submitAdjustment(page: Page): Promise<Response> {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && /\/v1\/states\/[^/]+\/adjustments$/.test(new URL(r.url()).pathname)),
    adjustDialog(page).getByRole('button', { name: 'Ajustar valor', exact: true }).click(),
  ]);
  return response;
}

/** The dialog "Simular cascata". */
export const cascadeDialog = (page: Page) => page.getByRole('dialog', { name: 'Simular cascata' });

/**
 * "Simular cascata" of the state on screen: the execution of the start (by the end of its text, "1.000,00 → 0,00"), the value
 * before it and, in a state by key, the key; the screen of the simulation opens. Returns the `POST` response.
 */
export async function simulateCascade(page: Page, execution: RegExp, before: string, key?: Record<string, string>): Promise<Response> {
  await currentValueBox(page).getByRole('button', { name: 'Simular cascata', exact: true }).click();
  const dialog = cascadeDialog(page);
  await dialog.getByRole('combobox', { name: 'Execução de partida' }).click();
  await page.getByRole('option', { name: execution }).click();
  for (const [part, value] of Object.entries(key ?? {})) await dialog.getByRole('textbox', { name: part, exact: true }).fill(value);
  await dialog.getByRole('textbox', { name: 'Valor antes desta execução', exact: true }).fill(before);
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && /\/v1\/states\/[^/]+\/cascade-simulations$/.test(new URL(r.url()).pathname)),
    dialog.getByRole('button', { name: 'Simular cascata', exact: true }).click(),
  ]);
  await expect(page.getByRole('heading', { level: 1, name: 'Simulação de cascata', exact: true })).toBeVisible();
  return response;
}

/** The parts of the screen of a cascade simulation. */
export const cascadeResult = (page: Page) => page.getByRole('region', { name: 'Resultado', exact: true });
export const cascadeSteps = (page: Page) => page.getByRole('region', { name: 'Passos', exact: true }).getByRole('listitem');

/** Waits for the simulation to finish ("Concluída"; real mode: the worker redoes the steps alone). */
export async function expectCascadeDone(page: Page, epic9: Epic9): Promise<void> {
  await expect(page.getByText('Concluída', { exact: true })).toBeVisible({ timeout: epic9.mode === 'real' ? REAL_RUN_TIMEOUT : 15_000 });
}
