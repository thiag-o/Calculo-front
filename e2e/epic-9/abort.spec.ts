// Epic 9 · the abort before the lock (backend plan, Contratos, "Aborto antes da trava"; E9-8): on a copy of the budget with a new
// state and the error limit at 0%, the 2 errors of the campaign stop the run before it asks for the lock: "Abortada", "O estado
// não mudou." in the panel, and in Estados the state is still "Ainda sem valor", with an empty statement. Both modes.
import { suffix } from '../epic-2/support/screens';
import { BUDGET_WORKFLOW, withErrorLimit } from './support/campaign';
import { expect, test } from './support/fixtures';
import { copyWithNewState, currentValueBox, expectStatus, openStates, stateRow, stateSection, statementTable, triggerBatch } from './support/screens';

test('com o limite de erro de 0% a execução aborta, e o estado continua sem valor', async ({ page, epic9 }) => {
  test.setTimeout(epic9.mode === 'real' ? 300_000 : 90_000);
  const id = suffix();
  const name = `Campanha orçamento aborto e2e ${id}`;
  const stateName = `Orçamento aborto ${id}`;
  await copyWithNewState(page, epic9, BUDGET_WORKFLOW, name, stateName, { change: withErrorLimit('0') });
  const { execution, panel } = await triggerBatch(page, name);
  epic9.worker?.finish(execution.id);
  await expectStatus(epic9, panel, 'Abortada');
  await expect(stateSection(page)).toContainText('O estado não mudou.');

  await openStates(page);
  await expect(stateRow(page, stateName)).toContainText('Ainda sem valor');
  await stateRow(page, stateName).getByRole('button', { name: stateName, exact: true }).click();
  await expect(currentValueBox(page)).toContainText('Ainda sem valor');
  await expect(statementTable(page)).toContainText('Nenhuma linha no extrato');
});
