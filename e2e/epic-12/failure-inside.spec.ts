// Epic 12 · the error inside the component (global plan, epic 12; brief F221): in a batch whose records fail inside the function
// (the block `calc_pontos` divides by zero for the records of 2 units), the panel of the execution groups the error under the path
// "Pontuação › calc_pontos"; the drawer of a record shows the path and the nested trace; **Depurar** opens the canvas of the
// frozen definition with the component expanded and the block that failed selected. On a copy made by the test.
import { suffix } from '../epic-2/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import { debugBlockPanel, debugHeading, errorGroupsBox, openExecution, recordsTable } from '../epic-11/support/screens';
import { keyText, traceDrawer } from '../epic-7/support/screens';
import { expect, test } from './support/fixtures';
import { FAILING_BLOCK, GROUP_NAME, prepareFailingPair } from './support/screens';

const GROUP_LABEL = `${GROUP_NAME} › ${FAILING_BLOCK}`;
/** The name of the block `calc_pontos`, which the backend writes in the message of the failure. */
const FAILING_BLOCK_NAME = 'Pontos';
const DEBUG_URL = /\/executions\/[0-9a-f-]{36}\/records\/[0-9a-f]{64}\/debug$/;

test('o registro que falha dentro do componente: o grupo, a gaveta com o caminho e a Depurar com o componente expandido no bloco', async ({ page, epic12 }) => {
  test.setTimeout(epic12.mode === 'real' ? 480_000 : 150_000);
  const { copy, made, batch } = await prepareFailingPair(page, epic12, `Campanha falha dentro e2e ${suffix()}`);
  await signInAfterApi(page, epic12, copy.apiOrigin, 'operator');
  await openExecution(page, batch.id, copy.name);

  await test.step('o painel agrupa o erro pelo caminho Pontuação › calc_pontos', async () => {
    const groups = errorGroupsBox(page);
    await expect(groups.getByText(GROUP_LABEL, { exact: true })).toBeVisible();
    await expect(groups.getByRole('button', { name: new RegExp(`^${GROUP_LABEL}, division_by_zero: \\d+ registros?\\. Filtrar os registros$`) })).toBeVisible();
  });

  await test.step('a gaveta do registro mostra o caminho até o bloco que falhou', async () => {
    const failed = { nota_id: '1', item_seq: '2' };
    await recordsTable(page).getByRole('button', { name: `Abrir o trace de ${keyText(failed)}`, exact: true }).click();
    const drawer = traceDrawer(page);
    await expect(drawer).toBeVisible();
    // The text the backend gives: it names the block ("Pontos"), not just the failure.
    await expect(drawer.getByText(`${GROUP_LABEL}: Divisão por zero em ${FAILING_BLOCK_NAME}.`)).toBeVisible();
    await expect(drawer.getByText('division_by_zero', { exact: true }).first()).toBeVisible();
    await drawer.press('Escape');
    await expect(drawer).toHaveCount(0);
  });

  await test.step('Depurar abre o componente expandido, com o bloco que falhou selecionado', async () => {
    await errorGroupsBox(page).getByRole('button', { name: `Depurar o primeiro registro de ${GROUP_LABEL}, division_by_zero`, exact: true }).click();
    await expect(page).toHaveURL(DEBUG_URL);
    await expect(debugHeading(page)).toBeVisible();
    const block = debugBlockPanel(page);
    await expect(block.getByText(`${GROUP_LABEL} · division_by_zero`, { exact: true })).toBeVisible();
    await expect(block.getByRole('heading', { level: 2, name: GROUP_NAME, exact: true })).toBeVisible();
    await expect(block.getByText(`${made.functionName} · v1`, { exact: true })).toBeVisible();
    const inside = block.getByRole('list', { name: `Blocos de ${made.functionName}` });
    await expect(inside.getByRole('button', { name: 'Pontos', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(inside.getByRole('button', { name: 'Multiplicador', exact: true })).toHaveAttribute('aria-pressed', 'false');
  });
});
