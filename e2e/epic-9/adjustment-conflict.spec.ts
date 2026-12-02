// Epic 9 · the conflict of the adjustment (E9-28; backend Q11): the modal "Ajustar valor" is open on version 49 when another
// person adjusts the value to 120,00 (version 50, through the API); sending it is `409 state_version_conflict`, with "O valor
// mudou desde que você abriu (agora 120,00, versão 50). Confira e ajuste de novo." and the value of the modal reloaded, so the
// next attempt goes with version 50. On a copy of the budget with a new state, after its first run. Both modes.
import { callApi, suffix } from '../epic-2/support/screens';
import type { Schemas } from '../support/contract';
import { BUDGET_WORKFLOW } from './support/campaign';
import { BUDGET_FIRST_RUN } from './support/expected';
import { expect, test } from './support/fixtures';
import { adjustDialog, copyWithNewState, currentValueBox, runBatch, sendAdjustment, stateSection, statementLine, submitAdjustment } from './support/screens';

const REASON = 'Aporte extra aprovado pela diretoria';

test('o ajuste com a versão velha é recusado com o valor e a versão de agora, e o seguinte passa', async ({ page, epic9 }) => {
  test.setTimeout(epic9.mode === 'real' ? 300_000 : 90_000);
  const id = suffix();
  const name = `Campanha orçamento conflito e2e ${id}`;
  const stateName = `Orçamento conflito ${id}`;
  const copy = await copyWithNewState(page, epic9, BUDGET_WORKFLOW, name, stateName);
  await runBatch(page, epic9, name);
  await stateSection(page).getByRole('button', { name: 'Abrir estado', exact: true }).click();
  await expect(currentValueBox(page)).toContainText(`versão ${BUDGET_FIRST_RUN.version}`);

  await currentValueBox(page).getByRole('button', { name: 'Ajustar valor', exact: true }).click();
  await expect(adjustDialog(page)).toContainText(`Valor atual 0,00 · versão ${BUDGET_FIRST_RUN.version}`);

  // Meanwhile, another person adjusts the same state.
  const other = await callApi(page, copy.apiOrigin, 'POST', `/v1/states/${copy.state.id}/adjustments`, {
    key: null,
    expected_version: BUDGET_FIRST_RUN.version,
    value: '120.00',
    reason: 'Ajuste de outra pessoa',
    cascade_simulation_id: null,
  } satisfies Schemas['NewStateAdjustment']);
  expect(other.status, 'o ajuste da outra pessoa').toBe(201);

  const refused = await sendAdjustment(page, '500,00', REASON);
  expect(refused.status(), 'o ajuste com a versão de quando o modal abriu').toBe(409);
  const dialog = adjustDialog(page);
  await expect(dialog).toContainText('O valor mudou desde que você abriu (agora 120,00, versão 50). Confira e ajuste de novo.');
  await expect(dialog).toContainText('Valor atual 120,00 · versão 50');

  const accepted = await submitAdjustment(page);
  expect(accepted.status(), 'o ajuste com a versão de agora').toBe(201);
  expect(accepted.request().postDataJSON()).toMatchObject({ expected_version: 50, value: '500.00', reason: REASON });
  await expect(dialog).toHaveCount(0);
  await expect(currentValueBox(page)).toContainText('500,00');
  await expect(currentValueBox(page)).toContainText('versão 51');
  await expect(statementLine(page, 51)).toContainText(REASON);
});
