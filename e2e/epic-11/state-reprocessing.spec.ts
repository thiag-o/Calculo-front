// Epic 11 · roteiro 14 (global plan): the reprocessing of a batch that applied an Estado corrects forward. The band of the
// confirmation says "O estado não muda. Depois de confirmar, o Fluxo propõe um ajuste."; after **Confirmar entrega** the state
// keeps its value and the panel shows what the reprocessing changed in it, with the cascade simulated from the reprocessing;
// **Ver proposta** opens the cascade with the proposed value and **Ajustar valor** writes the line "Ajuste pela cascata" in the
// statement. Simulated mode: the budget of the states simulation (e2e/support/states-simulation.ts) and its batch of February
// 2026; real mode: a copy of the "— orçamento" with a new state fixed at 2.500,00, its batch on the v1 and the v2 published
// (e2e/epic-11/support/screens.ts).
import type { Page } from '@playwright/test';
import { suffix } from '../epic-2/support/screens';
import { BUDGET_STATE } from '../epic-9/support/campaign';
import { adjustDialog, cascadeResult, currentValueBox, openState, statementTable, submitAdjustment } from '../epic-9/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import { EXAMPLES } from '../support/contract';
import { signIn } from '../support/screens';
import { expect, test } from './support/fixtures';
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
