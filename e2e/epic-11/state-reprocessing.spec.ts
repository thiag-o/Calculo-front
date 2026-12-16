// Epic 11 · roteiro 14 (global plan): the reprocessing of a batch that applied an Estado corrects forward. The band of the
// confirmation says "O estado não muda. Depois de confirmar, o Fluxo propõe um ajuste."; after **Confirmar entrega** the state
// keeps its value and the panel shows what the reprocessing changed in it, with the cascade simulated from the reprocessing;
// **Ver proposta** opens the cascade with the proposed value and **Ajustar valor** writes the line "Ajuste pela cascata" in the
// statement. Simulated mode: the budget of the states simulation (e2e/support/states-simulation.ts) and its batch of February
// 2026; real mode: a copy of the "— orçamento" with a new state fixed at 2.500,00, its batch on the v1 and the v2 published
// (e2e/epic-11/support/screens.ts).
//
// The cap per client (F227, the keyed state): reprocess a batch of the cap, **Simular cascata** of a changed key starts the cascade
// from the reprocessing itself (no `before_value`, it comes from the statement) and opens it; **Ajustar valor** adjusts the key
// with its version, and the key that had no value yet is born with version 0 and the id of the simulation. **Simular de novo**
// starts from the reprocessing too. Simulated mode only: a key born by a reprocessing needs data the real batches do not give.
import type { Page } from '@playwright/test';
import { suffix } from '../epic-2/support/screens';
import { BUDGET_STATE } from '../epic-9/support/campaign';
import { adjustDialog, cascadeResult, currentValueBox, openState, sendAdjustment, statementTable, submitAdjustment, valueRow } from '../epic-9/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import { EXAMPLES, type Schemas } from '../support/contract';
import { signIn } from '../support/screens';
import { CAP_EXECUTION_ID } from '../support/states-simulation';
import { expect, test, type Epic11 } from './support/fixtures';
import {
  awaitingBand,
  budgetCopyWithReprocessableBatch,
  confirmDelivery,
  executionPanel,
  openExecution,
  panelStatus,
  reprocessButton,
  reprocessDialog,
} from './support/screens';

test.use({ world: 'states' });

/** A number of the API ("548.10") as the screen writes it ("548,10"). */
const brazilian = (value: string) => Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const CAP_WORKFLOW = 'Campanha de referência — teto por cliente';
const CAP_STATE = EXAMPLES.StateCap.name;

const STATE_NOTICE = 'O estado não muda. Depois de confirmar, o Fluxo propõe um ajuste.';

test('reprocessar com Estado: a nota, o estado intacto, a proposta da cascata e o Ajustar valor', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 600_000 : 240_000);
  const real = epic11.mode === 'real';
  const prepared = real ? await budgetCopyWithReprocessableBatch(page, epic11, `Campanha orçamento reprocessar e2e ${suffix()}`, `Orçamento reprocessar e2e ${suffix()}`) : null;
  const workflow = prepared?.copy.name ?? EXAMPLES.ExecutionBudgetCampaign.workflow_name;
  const originId = prepared?.origin.id ?? EXAMPLES.ExecutionBudgetCampaign.id;
  const stateName = prepared?.state.name ?? BUDGET_STATE;
  if (prepared) await signInAfterApi(page, epic11, prepared.copy.apiOrigin, 'operator');
  else await signIn(page, epic11.account('operator'));

  await openState(page, stateName);
  const before = await currentValue(page);

  await test.step('Reprocessar: a faixa avisa que o estado não muda', async () => {
    const panel = await openExecution(page, originId, workflow);
    await reprocessButton(panel).click();
    await reprocessButton(reprocessDialog(page)).click();
    await expect(awaitingBand(page)).toBeVisible({ timeout: real ? 120_000 : 5_000 });
    await expect(page.getByText(STATE_NOTICE)).toBeVisible();
  });

  await test.step('Confirmar entrega: o painel mostra o que mudou no estado e a proposta da cascata', async () => {
    await confirmDelivery(page);
    await expect(panelStatus(executionPanel(page, workflow))).toHaveText('Com erros', { timeout: real ? 120_000 : 20_000 });
    const changes = page.getByRole('list', { name: 'O que o reprocessamento mudou no estado', exact: true });
    await expect(changes).toContainText(stateName);
  });

  await test.step('o estado continua com o mesmo valor', async () => {
    const panelUrl = page.url();
    await openState(page, stateName);
    expect(await currentValue(page)).toBe(before);
    await page.goto(panelUrl);
    const changes = page.getByRole('list', { name: 'O que o reprocessamento mudou no estado', exact: true });
    await changes.getByRole('button', { name: `Ver proposta de ${stateName}`, exact: true }).click({ timeout: real ? 120_000 : 20_000 });
  });

  await test.step('Ver proposta abre a cascata com o valor proposto; Ajustar valor escreve o Ajuste pela cascata', async () => {
    await expect(page.getByRole('heading', { level: 1, name: 'Simulação de cascata', exact: true })).toBeVisible();
    await expect(cascadeResult(page)).toContainText('pela simulação', { timeout: real ? 120_000 : 15_000 });
    // Simulated mode: the screen writes "pela simulação" with the final simulated value, read here from the contract's example
    // (the real value is the back's to calculate).
    if (!real) await expect(cascadeResult(page)).toContainText(`pela simulação ${brazilian(EXAMPLES.CascadeSimulationReprocessing.simulated_final)}`);
    await cascadeResult(page).getByRole('button', { name: 'Ajustar valor', exact: true }).click();
    await expect(adjustDialog(page).getByRole('textbox', { name: 'Motivo', exact: true })).toHaveValue(/^Correção pela simulação de cascata de \d{2}\/\d{2}\/\d{4}\.$/);
    const response = await submitAdjustment(page);
    expect(response.status(), 'ajustar o valor pela proposta').toBe(201);
    // The adjustment goes back to the state, with the line in the statement.
    await expect(page.getByRole('heading', { level: 1, name: stateName, exact: true })).toBeVisible();
    await expect(statementTable(page)).toContainText('Ajuste pela cascata');
  });
});

/** The text of the box "Valor atual" of the state on screen (the value and its version). */
async function currentValue(page: Page): Promise<string> {
  const box = currentValueBox(page);
  await expect(box).toBeVisible();
  return (await box.innerText()).replace(/\s+/g, ' ').trim();
}

/** The cascades the section **Estado** starts: `POST /v1/states/{id}/cascade-simulations`. */
const isCascadeStart = (request: { method(): string; url(): string }) => request.method() === 'POST' && /\/v1\/states\/[^/]+\/cascade-simulations$/.test(new URL(request.url()).pathname);

/**
 * Simulated mode: the Operador reprocesses the batch of the cap per client and confirms; ends on the panel of the reprocessing,
 * with the list of the keys that changed. Returns the id of the reprocessing.
 */
async function reprocessTheCap(page: Page, epic11: Epic11): Promise<string> {
  await signIn(page, epic11.account('operator'));
  const panel = await openExecution(page, CAP_EXECUTION_ID, CAP_WORKFLOW);
  await reprocessButton(panel).click();
  await reprocessButton(reprocessDialog(page)).click();
  await expect(awaitingBand(page)).toBeVisible();
  const reprocessingId = /\/executions\/([0-9a-f-]{36})/.exec(page.url())?.[1];
  expect(reprocessingId, 'o painel do reprocessamento tem o id na URL').toBeDefined();
  await confirmDelivery(page);
  await expect(panelStatus(executionPanel(page, CAP_WORKFLOW))).toHaveText('Com erros');
  const keys = page.getByRole('list', { name: `Chaves que mudaram em ${CAP_STATE}`, exact: true });
  await expect(keys).toBeVisible();
  return reprocessingId!;
}

/** **Simular cascata** of a key in the section **Estado**; returns the body the screen sent and waits for the simulation. */
async function simulateKey(page: Page, client: string): Promise<{ id: string; body: unknown }> {
  const keys = page.getByRole('list', { name: `Chaves que mudaram em ${CAP_STATE}`, exact: true });
  const [request] = await Promise.all([
    page.waitForRequest(isCascadeStart),
    keys.getByRole('button', { name: `Simular cascata da chave cliente_id ${client}`, exact: true }).click(),
  ]);
  const response = await request.response();
  await expect(page.getByRole('heading', { level: 1, name: 'Simulação de cascata', exact: true })).toBeVisible();
  return { id: ((await response!.json()) as Schemas['CascadeSimulation']).id, body: request.postDataJSON() };
}

test('teto por cliente: a chave com valor simula a cascata do reprocessamento e ajusta com a versão dela', async ({ page, epic11 }) => {
  test.skip(epic11.mode === 'real', 'Só no simulado: o reprocessamento do teto por cliente com a chave nova depende dos dados do back (CK11).');
  const reprocessingId = await reprocessTheCap(page, epic11);

  const started = await simulateKey(page, '2');
  // From the reprocessing itself, with no value before: it comes from the statement.
  expect(started.body).toEqual({ from_execution_id: reprocessingId, key: { cliente_id: '2' } });
  await expect(cascadeResult(page)).toContainText('Valor atual 30,74 · pela simulação 18,24 · diferença -12,50');

  await cascadeResult(page).getByRole('button', { name: 'Ajustar valor', exact: true }).click();
  await expect(adjustDialog(page)).toContainText('Chave 2 · Valor atual 30,74 · versão 7');
  const response = await submitAdjustment(page);
  expect(response.status(), 'ajustar a chave 2 pela proposta').toBe(201);
  expect(response.request().postDataJSON()).toMatchObject({ key: { cliente_id: '2' }, expected_version: 7, value: '18.24', cascade_simulation_id: started.id });
  await expect(page.getByRole('heading', { level: 1, name: CAP_STATE, exact: true })).toBeVisible();
  await expect(valueRow(page, '2')).toContainText('18,24');
});

test('teto por cliente: a chave que ainda não tem valor mostra a proposta e o Ajustar valor a faz nascer, com versão 0', async ({ page, epic11 }) => {
  test.skip(epic11.mode === 'real', 'Só no simulado: o reprocessamento do teto por cliente com a chave nova depende dos dados do back (CK11).');
  const reprocessingId = await reprocessTheCap(page, epic11);

  const started = await simulateKey(page, '9');
  expect(started.body).toEqual({ from_execution_id: reprocessingId, key: { cliente_id: '9' } });
  // The base is the initial value of the state (200,00), version 0: the key has no value yet.
  await expect(cascadeResult(page)).toContainText('Valor atual 200,00 · pela simulação 187,50 · diferença -12,50');

  await cascadeResult(page).getByRole('button', { name: 'Ajustar valor', exact: true }).click();
  await expect(adjustDialog(page)).toContainText('Chave 9 · Valor atual 200,00 · versão 0');
  const response = await submitAdjustment(page);
  expect(response.status(), 'ajustar a chave que ainda não tem valor').toBe(201);
  expect(response.request().postDataJSON()).toMatchObject({ key: { cliente_id: '9' }, expected_version: 0, value: '187.50', cascade_simulation_id: started.id });

  // The key is born (versions 1 and 2) and shows in the list of the state.
  await expect(page.getByRole('heading', { level: 1, name: CAP_STATE, exact: true })).toBeVisible();
  await expect(currentValueBox(page)).toContainText('9 chaves');
  await expect(valueRow(page, '9')).toContainText('187,50');
});

test('teto por cliente: depois que o estado muda, Simular de novo parte do reprocessamento, sem o valor de antes', async ({ page, epic11 }) => {
  test.skip(epic11.mode === 'real', 'Só no simulado: o reprocessamento do teto por cliente com a chave nova depende dos dados do back (CK11).');
  const reprocessingId = await reprocessTheCap(page, epic11);
  await simulateKey(page, '2');
  const cascadeUrl = page.url();

  // Someone adjusts the key by hand: the version of the key is no longer the one the simulation started from.
  await page.getByRole('button', { name: 'Voltar para o estado', exact: true }).click();
  await valueRow(page, '2').getByRole('button', { name: 'Ajustar valor da chave 2', exact: true }).click();
  expect((await sendAdjustment(page, '50,00', 'Bônus de atendimento ao cliente 2')).status()).toBe(201);
  await expect(valueRow(page, '2')).toContainText('50,00');

  await page.goto(cascadeUrl);
  // The reloaded simulation answers "pending" once, then done on the next poll (2 s).
  await expect(cascadeResult(page)).toContainText('O estado mudou depois desta simulação. Simule de novo para ajustar.', { timeout: 15_000 });
  const [request] = await Promise.all([
    page.waitForRequest(isCascadeStart),
    cascadeResult(page).getByRole('button', { name: 'Simular de novo', exact: true }).click(),
  ]);
  // From the reprocessing, not from the batch it came from (that would redo the account with the old version), and with no value before.
  expect(request.postDataJSON()).toEqual({ from_execution_id: reprocessingId, key: { cliente_id: '2' } });
  await expect(page).not.toHaveURL(cascadeUrl);
  await expect(cascadeResult(page)).toContainText('Valor atual 50,00 · pela simulação 37,50 · diferença -12,50');
});
