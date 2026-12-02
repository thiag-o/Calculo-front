// Epic 9 · two executions in parallel without conflict (fluxo "duas execuções em paralelo sem conflito"; E9-7): on a copy of the
// budget with a new state of fixed initial value 2.500,00, two runs of February (the second confirming the overlap). The first to
// get the lock goes from 2.500,00 to 585,60; the other waits in "Aguardando estado", with the link to the one that holds the
// lock, and goes from 585,60 to 0,00, with (6, 1) getting 145,52; the two CSVs together grant 2.500,00 and the statement has 97
// lines, with no version repeated.
// Both modes. The wait itself is seen in simulated mode, where the test moves each execution to the application; in real mode
// the worker decides who gets there first (and the other may never wait, if the first is done by then): the test checks the
// order by the values each one applied.
import { suffix } from '../epic-2/support/screens';
import { executionPanel } from '../epic-7/support/screens';
import { BUDGET_WORKFLOW } from './support/campaign';
import { PARALLEL } from './support/expected';
import { expect, test } from './support/fixtures';
import { sum } from './support/rule';
import { copyWithNewState, csvByColumn, csvLine, currentValueBox, expectStatus, readExecution, stateSection, statementRows, triggerBatch, waitNote } from './support/screens';

/** A number of the API ("585.60") as the screen writes it ("585,60"). */
const brazilian = (value: string) => Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

test('duas execuções em paralelo: uma espera a trava da outra, e juntas concedem 2.500,00', async ({ page, epic9 }) => {
  test.setTimeout(epic9.mode === 'real' ? 600_000 : 120_000);
  const id = suffix();
  const name = `Campanha orçamento paralelo e2e ${id}`;
  const stateName = `Orçamento paralelo ${id}`;
  const copy = await copyWithNewState(page, epic9, BUDGET_WORKFLOW, name, stateName, { initialValue: { kind: 'fixed', value: PARALLEL.initial } });

  const first = (await triggerBatch(page, name)).execution;
  const second = await triggerBatch(page, name);
  expect(second.execution.overlap_of?.id, 'a segunda confirma a sobreposição da primeira').toBe(first.id);

  if (epic9.mode === 'simulated') {
    await test.step('a segunda chega à aplicação com a primeira aplicando: Aguardando estado, com o link para ela', async () => {
      epic9.advance(first.id, 'applying_state');
      epic9.advance(second.execution.id, 'awaiting_state');
      await expectStatus(epic9, second.panel, 'Aguardando estado');
      await expect(waitNote(page)).toContainText(`Aguardando a execução ${first.id.slice(0, 6)} terminar de aplicar o estado ${stateName}.`);
      await waitNote(page).getByRole('button', { name: first.id.slice(0, 6), exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/executions/${first.id}$`));
      await expectStatus(epic9, executionPanel(page, name), 'Calculando');
      epic9.worker?.finish(first.id);
      epic9.worker?.finish(second.execution.id);
    });
  }

  await test.step('no fim, uma foi de 2.500,00 a 585,60 e a outra de 585,60 a 0,00', async () => {
    for (const each of [first.id, second.execution.id]) {
      await page.goto(`/executions/${each}`);
      await expectStatus(epic9, executionPanel(page, name), 'Com erros');
    }
    const runs = await Promise.all([first.id, second.execution.id].map((each) => readExecution(page, copy.apiOrigin, each)));
    const earlier = runs.find((run) => run.state_application?.states[0]?.before === PARALLEL.initial);
    const later = runs.find((run) => run !== earlier);
    expect(earlier?.state_application?.states[0], 'a primeira a pegar a trava').toMatchObject({ before: PARALLEL.initial, after: PARALLEL.middle });
    expect(later?.state_application?.states[0], 'a que esperou').toMatchObject({ before: PARALLEL.middle, after: '0.00', version_after: PARALLEL.lines });

    await page.goto(`/executions/${later!.id}`);
    await expect(stateSection(page)).toContainText(`${stateName} · ${brazilian(PARALLEL.middle)} → 0,00 · 48 registros · versão ${PARALLEL.lines}`);
    const laterRows = await csvByColumn(page, executionPanel(page, name));
    expect(csvLine(laterRows, PARALLEL.granted.key)?.pontos_concedidos, '(6, 1) recebe o resto').toBe(PARALLEL.granted.value);

    await page.goto(`/executions/${earlier!.id}`);
    await expect(stateSection(page)).toContainText(`${stateName} · ${brazilian(PARALLEL.initial)} → ${brazilian(PARALLEL.middle)} · 48 registros · versão 49`);
    const earlierRows = await csvByColumn(page, executionPanel(page, name));
    const granted = [...earlierRows, ...laterRows].reduce((total, row) => sum(total, row.pontos_concedidos ?? '0.00'), '0.00');
    expect(granted, 'os dois CSVs somam o valor inicial').toBe(PARALLEL.initial);

    await stateSection(page).getByRole('button', { name: 'Abrir estado', exact: true }).click();
    await expect(currentValueBox(page)).toContainText(`versão ${PARALLEL.lines}`);
    // 97 lines, 50 per page: the first page and "Carregar mais".
    await expect(statementRows(page)).toHaveCount(50);
    await page.getByRole('button', { name: 'Carregar mais', exact: true }).click();
    await expect(statementRows(page)).toHaveCount(PARALLEL.lines);
    const versions = await statementRows(page).evaluateAll((rows) => rows.map((row) => row.querySelector('td, th')?.textContent ?? ''));
    expect(new Set(versions).size, 'nenhuma versão repetida').toBe(PARALLEL.lines);
  });
});
