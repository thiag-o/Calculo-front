// Epic 11 · roteiro 10 and 13 (global plan): **Depurar** a record with error of the "— falhas" (the canvas of the frozen
// definition with the values of the record, the block `fator` selected with its error, **Anterior** and **Próximo** in the
// group, **Salvar como teste** with the reason for a record with error and the proposal for one without), the minimal trace
// (no values to debug) and the values of the trace drawer in the Brazilian pattern by the types of the catalog frozen in the
// execution. Each flow on its own copy (e2e/epic-11/support/screens.ts).
import type { Locator } from '@playwright/test';
import { suffix } from '../epic-2/support/screens';
import { keyText, traceDrawer } from '../epic-7/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import type { Schemas } from '../support/contract';
import { FACTOR_BLOCK, firstCalculated, repeatedFactorKeys } from '../support/failures-campaign';
import { expect, test } from './support/fixtures';
import { debugBlockPanel, debugHeading, debugNavigation, errorGroupsBox, failuresCopyWithBatch, openExecution, recordsTable } from './support/screens';

type Definition = Schemas['WorkflowDefinition'];

const FIRST_OF_GROUP = `Depurar o primeiro registro de ${FACTOR_BLOCK}, multiple_rows`;
const DEBUG_URL = /\/executions\/[0-9a-f-]{36}\/records\/[0-9a-f]{64}\/debug$/;

/** The definition with the minimal trace: the execution keeps only the hashes (E8). */
const minimalTrace = (definition: Definition): Definition => ({ ...definition, settings: { ...definition.settings, trace_level: 'minimal' } });

test('o Operador depura o primeiro registro do erro: o canvas, o bloco que falhou e Anterior/Próximo no grupo', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 300_000 : 120_000);
  const { copy, origin } = await failuresCopyWithBatch(page, epic11, `Campanha depurar e2e ${suffix()}`);
  await signInAfterApi(page, epic11, copy.apiOrigin, 'operator');
  const failed = repeatedFactorKeys();
  const total = failed.length;

  await openExecution(page, origin.id, copy.name);
  await errorGroupsBox(page).getByRole('button', { name: FIRST_OF_GROUP, exact: true }).click();
  await expect(page).toHaveURL(DEBUG_URL);
  await expect(debugHeading(page)).toHaveText(`Depurar o registro ${keyText(failed[0]!)}`);
  await expect(page.getByRole('region', { name: 'Canvas do registro', exact: true })).toBeVisible();

  await test.step('o bloco que falhou vem selecionado, com o erro', async () => {
    const block = debugBlockPanel(page);
    await expect(block.getByRole('heading', { level: 2, name: FACTOR_BLOCK, exact: true })).toBeVisible();
    await expect(block).toContainText('multiple_rows');
  });

  await test.step('Anterior e Próximo passam pelos registros do grupo', async () => {
    const navigation = debugNavigation(page);
    await expect(navigation).toContainText(position(1, total));
    await expect(navigation.getByRole('button', { name: 'Anterior', exact: true })).toBeDisabled();
    const first = page.url();
    await navigation.getByRole('button', { name: 'Próximo', exact: true }).click();
    await expect(navigation).toContainText(position(2, total));
    await expect(debugHeading(page)).toHaveText(`Depurar o registro ${keyText(failed[1]!)}`);
    await expect(page).not.toHaveURL(first);
    await navigation.getByRole('button', { name: 'Anterior', exact: true }).click();
    await expect(navigation).toContainText(position(1, total));
    await expect(page).toHaveURL(first);
  });

  await test.step('o Operador não cria teste: sem Salvar como teste', async () => {
    // The screen loaded: the record, its block and the position in the group.
    await expect(debugBlockPanel(page).getByRole('heading', { level: 2, name: FACTOR_BLOCK, exact: true })).toBeVisible();
    await expect(debugNavigation(page)).toContainText(position(1, total));
    await expect(page.getByRole('button', { name: 'Salvar como teste', exact: true })).toHaveCount(0);
  });

  await page.getByRole('button', { name: 'Voltar para a execução', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/executions/${origin.id}$`));
});

test('Salvar como teste na Depurar: o motivo num registro com erro e a proposta num registro calculado', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 300_000 : 120_000);
  const { copy, origin } = await failuresCopyWithBatch(page, epic11, `Campanha teste depurar e2e ${suffix()}`);
  await signInAfterApi(page, epic11, copy.apiOrigin, 'admin');

  await openExecution(page, origin.id, copy.name);
  await errorGroupsBox(page).getByRole('button', { name: FIRST_OF_GROUP, exact: true }).click();
  await expect(debugHeading(page)).toBeVisible();
  const save = page.getByRole('button', { name: 'Salvar como teste', exact: true });
  await expect(save).toBeDisabled();
  await expect(page.getByText('Só um registro calculado sem erro vira teste.')).toBeAttached();

  await page.getByRole('button', { name: 'Voltar para a execução', exact: true }).click();
  const calculated = keyOf(firstCalculated().recordKey);
  await recordsTable(page).getByRole('button', { name: `Depurar ${keyText(calculated)}`, exact: true }).click();
  await expect(debugHeading(page)).toHaveText(`Depurar o registro ${keyText(calculated)}`);
  // The values of the record loaded (the canvas), so the note of the minimal trace would be there by now.
  await expect(page.getByRole('region', { name: 'Canvas do registro', exact: true })).toBeVisible();
  await expect(page.getByText('Esta execução guardou o trace mínimo. Não há valores para depurar.')).toHaveCount(0);
  await save.click();
  const dialog = page.getByRole('dialog', { name: 'Salvar como teste' });
  await expect(dialog.getByText('Confira as saídas esperadas: elas vieram do resultado de hoje.')).toBeVisible();
  // The roteiro sees the proposal and does not save.
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test('com o trace mínimo, a Depurar avisa que não há valores para depurar', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 300_000 : 120_000);
  const { copy, origin } = await failuresCopyWithBatch(page, epic11, `Campanha trace mínimo e2e ${suffix()}`, minimalTrace);
  await signInAfterApi(page, epic11, copy.apiOrigin, 'operator');

  await openExecution(page, origin.id, copy.name);
  await recordsTable(page).getByRole('button', { name: `Depurar ${keyText(keyOf(firstCalculated().recordKey))}`, exact: true }).click();
  await expect(debugHeading(page)).toBeVisible();
  await expect(page.getByText('Esta execução guardou o trace mínimo. Não há valores para depurar.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Canvas do registro', exact: true })).toHaveCount(0);
});

test('a gaveta do trace mostra os valores no padrão brasileiro pelos tipos do catálogo', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 300_000 : 120_000);
  const { copy, origin } = await failuresCopyWithBatch(page, epic11, `Campanha tipos e2e ${suffix()}`);
  await signInAfterApi(page, epic11, copy.apiOrigin, 'operator');
  const record = firstCalculated();
  const value = String(record.trace.inputs.find((input) => input.variable === 'valor_item')?.value);
  expect(value, 'o valor do item, um decimal de escala 2').toMatch(/^\d+\.\d{2}$/);

  await openExecution(page, origin.id, copy.name);
  await recordsTable(page).getByRole('button', { name: `Abrir o trace de ${keyText(keyOf(record.recordKey))}`, exact: true }).click();
  const drawer = traceDrawer(page);
  await expect(drawer).toBeVisible();
  // The decimal with the comma, the boolean in words: the types of the catalog frozen in the execution.
  await expect(inputValue(drawer, 'valor_item')).toHaveText(value.replace('.', ','));
  await expect(inputValue(drawer, 'cancelado')).toHaveText('falso');
  await expect(outputValue(drawer, 'elegivel')).toHaveText(record.trace.outputs.elegivel === true ? 'verdadeiro' : 'falso');
});

/** "1 de 4" as the position in the group, not the end of a larger number ("11 de 4") nor the start of one ("1 de 40"). */
const position = (index: number, total: number) => new RegExp(`(?<!\\d)${String(index)} de ${String(total)}(?!\\d)`);

/** The value of an input in "Entradas" of the trace drawer: its own element, apart from the name and the origin. */
const inputValue = (drawer: Locator, name: string) =>
  drawer
    .getByRole('region', { name: 'Entradas', exact: true })
    .getByRole('listitem')
    .filter({ has: drawer.page().locator('.fc-unit-run-trace-input-name', { hasText: new RegExp(`^${name}$`) }) })
    .locator('.fc-unit-run-trace-input-value');

/** The value of an output in "Saídas" (a term and its definition), apart from the name. */
const outputValue = (drawer: Locator, name: string) =>
  drawer
    .getByRole('region', { name: 'Saídas', exact: true })
    .getByRole('term')
    .filter({ hasText: new RegExp(`^${name}$`) })
    .locator('xpath=following-sibling::*[1]');

/** The key of a record of the engine as the panel names it. */
function keyOf(key: Readonly<Record<string, string | null>>): { nota_id: string; item_seq: string } {
  return { nota_id: key.nota_id ?? '', item_seq: key.item_seq ?? '' };
}
