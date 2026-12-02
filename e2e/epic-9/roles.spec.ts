// Epic 9 · the roles (E9-27 to E9-30; backend Q13): the Admin prepares a copy of the budget with a new state and runs it;
// - the Operador (`states.view`, `states.adjust`) sees Estados, adjusts the value and simulates the cascade, without "Ver
//   registros" (no `traces.view` nor `simulations.run`);
// - the Configurador (`workflows.edit`, `simulations.run`, no `states.view`) creates the block and the state and sees the state in
//   "Calcular", without the item Estados and without "Abrir estado";
// - the Auditor (every `.view`) sees the state, the statement and the section of the panel, without "Ajustar valor" nor "Simular
//   cascata", and writes nothing.
// Both modes.
import type { Page } from '@playwright/test';
import { suffix } from '../epic-2/support/screens';
import { writeFormula } from '../epic-4/support/screens';
import { openBottomTab, openEditor, traceBlock } from '../epic-5/support/screens';
import { copyAsAdmin, openWorkflow, switchAccount } from '../epic-7/support/screens';
import { calculateRecord } from '../epic-8/support/screens';
import { BUDGET_WORKFLOW, CAMPAIGN_WORKFLOW, RULE } from './support/campaign';
import { expect, test, type Epic9 } from './support/fixtures';
import {
  canvasToolbar,
  cascadeSteps,
  copyWithNewState,
  currentValueBox,
  expectCascadeDone,
  openState,
  ruleField,
  runBatch,
  sendAdjustment,
  simulateCascade,
  stateProperties,
  statesLink,
  statementLine,
  statementTable,
} from './support/screens';

/** The Admin's copy of the budget with a new state, run once (0,00 at version 49); the page ends signed in as the Admin. */
async function preparedBudget(page: Page, epic9: Epic9, label: string): Promise<{ name: string; stateName: string }> {
  const id = suffix();
  const name = `Campanha orçamento ${label} e2e ${id}`;
  const stateName = `Orçamento ${label} ${id}`;
  await copyWithNewState(page, epic9, BUDGET_WORKFLOW, name, stateName);
  await runBatch(page, epic9, name);
  return { name, stateName };
}

test('o Operador vê Estados, ajusta o valor e simula a cascata, sem Ver registros', async ({ page, epic9 }) => {
  test.setTimeout(epic9.mode === 'real' ? 300_000 : 90_000);
  const { stateName } = await preparedBudget(page, epic9, 'operador');
  await switchAccount(page, epic9, 'admin', 'operator');
  await expect(statesLink(page)).toBeVisible();
  await openState(page, stateName);

  await currentValueBox(page).getByRole('button', { name: 'Ajustar valor', exact: true }).click();
  const adjusted = await sendAdjustment(page, '100,00', 'Reserva do Operador para o fim do mês');
  expect(adjusted.status(), 'o Operador ajusta').toBe(201);
  await expect(currentValueBox(page)).toContainText('versão 50');

  const simulated = await simulateCascade(page, /1\.000,00 → 0,00$/, '1.000,00');
  expect(simulated.status(), 'o Operador simula a cascata').toBe(202);
  await expectCascadeDone(page, epic9);
  await expect(cascadeSteps(page)).toHaveCount(2);
  await expect(page.getByRole('button', { name: /^Ver registros/ })).toHaveCount(0);
});

test('o Configurador cria o bloco e o estado e vê o Calcular, sem o item Estados', async ({ page, epic9 }) => {
  test.setTimeout(epic9.mode === 'real' ? 300_000 : 90_000);
  const id = suffix();
  const name = `Campanha configurador e2e ${id}`;
  const stateName = `Reserva configurador ${id}`;
  await copyAsAdmin(page, epic9, CAMPAIGN_WORKFLOW, name);
  await switchAccount(page, epic9, 'admin', 'configurator');
  await expect(statesLink(page)).toHaveCount(0);
  await openWorkflow(page, name);
  await openEditor(page, name);

  await canvasToolbar(page).getByRole('button', { name: 'Estado', exact: true }).click();
  const block = page.getByRole('dialog', { name: 'Novo bloco de Estado' });
  await block.getByRole('combobox', { name: 'Estado', exact: true }).click();
  await page.getByRole('option', { name: 'Novo estado…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo estado' });
  await dialog.getByRole('textbox', { name: 'Nome', exact: true }).fill(stateName);
  await dialog.getByRole('textbox', { name: 'Valor', exact: true }).fill('300,00');
  const [created] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && /^\/v1\/workflows\/[^/]+\/states$/.test(new URL(r.url()).pathname)),
    dialog.getByRole('button', { name: 'Salvar', exact: true }).click(),
  ]);
  expect(created.status(), 'o Configurador cria o estado').toBe(201);
  await block.getByRole('button', { name: 'Criar bloco', exact: true }).click();
  await writeFormula(page, ruleField(page, stateName), RULE);
  // Without `states.view` the block has no link to the screen of the state.
  await expect(stateProperties(page).getByRole('button', { name: 'Abrir estado', exact: true })).toHaveCount(0);

  await openBottomTab(page, 'Calcular');
  const form = await calculateRecord(page, { nota_id: '1', item_seq: '1' });
  await expect(traceBlock(form, stateName)).toContainText('Antes 300,00 · depois 276,66');
});

test('o Auditor vê o estado, o extrato e a seção do painel, sem ajustar nem simular', async ({ page, epic9 }) => {
  test.setTimeout(epic9.mode === 'real' ? 300_000 : 90_000);
  const { name, stateName } = await preparedBudget(page, epic9, 'auditor');
  await switchAccount(page, epic9, 'admin', 'auditor');
  const writes: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/v1/') && !path.startsWith('/v1/session') && !['GET', 'OPTIONS'].includes(request.method())) writes.push(`${request.method()} ${path}`);
  });
  await expect(statesLink(page)).toBeVisible();
  await openState(page, stateName);
  await expect(currentValueBox(page)).toContainText('versão 49');
  await expect(page.getByRole('button', { name: 'Ajustar valor', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Simular cascata', exact: true })).toHaveCount(0);
  await expect(statementTable(page)).toBeVisible();

  // The origin of a line opens the panel of the execution, with the section Estado.
  await statementLine(page, 2).getByRole('button', { name: /^Execução / }).click();
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Estado', exact: true })).toContainText(`${stateName} · 1.000,00 → 0,00 · 48 registros · versão 49`);
  expect(writes, 'o Auditor não grava nada').toEqual([]);
});
