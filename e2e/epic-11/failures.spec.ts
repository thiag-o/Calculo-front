// Epic 11 · roteiro 9 to 11 (global plan): the batch of February 2026 of a copy of the "Campanha de referência — falhas" (the
// Excel of the factors with the category CIM in two rows) ends with errors `multiple_rows` in "Fator da categoria". The
// Operador ignores records with a justification, by the selection and by the error group (they leave the errors and go to
// "Ignorados", with who and why), and **Reprocessar falhas** with the corrected `fatores.xlsx` rereads only the records with
// error: the ones of CIM are delivered. Each flow on its own copy (e2e/epic-11/support/screens.ts).
import { suffix } from '../epic-2/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import { FACTOR_BLOCK, REPEATED_FACTORS, repeatedFactorKeys } from '../support/failures-campaign';
import { expect, test } from './support/fixtures';
import {
  DISMISS_JUSTIFICATION,
  countText,
  correctedFactorsFile,
  dismissDialog,
  dismissedSection,
  errorGroupsBox,
  executionPanel,
  failureRetryDialog,
  failuresCopyWithBatch,
  openExecution,
  panelStatus,
  recordKeys,
  recordsTable,
  sendDismissal,
} from './support/screens';

const GROUP = `${FACTOR_BLOCK}, multiple_rows`;

/** "1 registro" / "4 registros". */
const records = (count: number) => `${String(count)} ${count === 1 ? 'registro' : 'registros'}`;

test('o Operador ignora com justificativa: um registro pela seleção e o resto pelo grupo do erro', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 300_000 : 120_000);
  const { copy, origin } = await failuresCopyWithBatch(page, epic11, `Campanha ignorar e2e ${suffix()}`);
  await signInAfterApi(page, epic11, copy.apiOrigin, 'operator');
  const failed = repeatedFactorKeys();
  expect(failed.length, 'o "— falhas" tem mais de um registro de CIM com erro').toBeGreaterThan(1);
  const [first] = failed;

  const panel = await openExecution(page, origin.id, copy.name);
  await expect(panelStatus(panel)).toHaveText('Com erros');
  await expect(errorGroupsBox(page).getByRole('listitem').filter({ hasText: FACTOR_BLOCK })).toContainText(countText(records(failed.length)));

  await test.step('pela seleção: só o registro escolhido', async () => {
    await panel.getByRole('button', { name: 'Selecionar registros', exact: true }).click();
    await recordsTable(page).getByRole('checkbox', { name: `Selecionar nota_id ${first!.nota_id} · item_seq ${first!.item_seq}`, exact: true }).check();
    await panel.getByRole('group', { name: 'Seleção de registros', exact: true }).getByRole('button', { name: 'Ignorar com justificativa', exact: true }).click();
    await expect(dismissDialog(page)).toHaveAccessibleName('Ignorar 1 registro com erro?');
    await expect(dismissDialog(page).getByText('Não dá para desfazer. Fica registrado quem, quando e por quê.')).toBeVisible();
    // Under 10 characters the button says why it waits.
    await dismissDialog(page).getByLabel('Justificativa').fill('curta');
    await expect(dismissDialog(page).getByRole('button', { name: 'Ignorar com justificativa', exact: true })).toBeDisabled();
    await sendDismissal(page);
    await expect(dismissedSection(page)).toContainText(DISMISS_JUSTIFICATION);
    await expect(dismissedSection(page)).toContainText(epic11.accountName('operator'));
    await expect(dismissedSection(page)).toContainText(countText('1 registro ignorado com justificativa'));
    await expect(recordsTable(page).getByRole('row').filter({ hasText: new RegExp(`nota_id ${first!.nota_id} · item_seq ${first!.item_seq}(?!\\d)`) }).first()).toContainText('ignorado com justificativa');
  });

  await test.step('pelo grupo do erro: os que sobraram', async () => {
    const group = errorGroupsBox(page).getByRole('button', { name: `Ignorar com justificativa os ${records(failed.length - 1)} de ${GROUP}`, exact: true });
    await group.click();
    await expect(dismissDialog(page)).toHaveAccessibleName(`Ignorar ${records(failed.length - 1)} com erro?`);
    await sendDismissal(page, 'Categoria repetida no arquivo; o cliente corrige no mês que vem.');
    await expect(dismissedSection(page)).toContainText(countText(`${records(failed.length)} ignorados com justificativa`));
    await expect(errorGroupsBox(page).getByRole('listitem').filter({ hasText: FACTOR_BLOCK })).toHaveCount(0);
  });

  const dismissed = await recordKeys(page, copy.apiOrigin, origin.id, 'dismissed');
  expect(dismissed.map((record) => `${record.record_key.nota_id ?? ''}/${record.record_key.item_seq ?? ''}`).sort()).toEqual(
    failed.map((key) => `${key.nota_id}/${key.item_seq}`).sort(),
  );
});

test('Reprocessar falhas com o fatores.xlsx corrigido relê só os registros com erro e entrega os de CIM', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 300_000 : 120_000);
  const { copy, origin } = await failuresCopyWithBatch(page, epic11, `Campanha falhas e2e ${suffix()}`);
  await signInAfterApi(page, epic11, copy.apiOrigin, 'operator');
  const failed = repeatedFactorKeys();
  const errors = await recordKeys(page, copy.apiOrigin, origin.id, 'error');

  const panel = await openExecution(page, origin.id, copy.name);
  await panel.getByRole('button', { name: 'Reprocessar falhas', exact: true }).click();
  const dialog = failureRetryDialog(page);
  await expect(dialog.getByText(`Relê só os ${records(errors.length)} com erro, na mesma versão e no mesmo período.`)).toBeVisible();
  const files = dialog.getByRole('region', { name: 'Arquivos lidos', exact: true });
  await expect(files).toContainText(REPEATED_FACTORS.name);
  await dialog.getByLabel(`Arquivo corrigido de ${REPEATED_FACTORS.name} (.xlsx)`, { exact: true }).setInputFiles(correctedFactorsFile(epic11.mode));
  await expect(files).toContainText(correctedFactorsFile(epic11.mode).name);
  await dialog.getByRole('button', { name: 'Reprocessar falhas', exact: true }).click();
  await expect(dialog).toHaveCount(0);

  // The retry opens in its panel: a new execution, with only the records that had an error.
  await expect(page).not.toHaveURL(new RegExp(`/executions/${origin.id}$`));
  const retry = executionPanel(page, copy.name);
  await expect(panelStatus(retry)).toHaveText('Com erros', { timeout: epic11.mode === 'real' ? 120_000 : 20_000 });
  // Something positive of the new execution before the absence: its CSV is there (the origin one is not on this address).
  await expect(retry.getByRole('button', { name: 'Baixar CSV', exact: true })).toBeVisible();
  await expect(errorGroupsBox(page).getByRole('listitem').filter({ hasText: FACTOR_BLOCK })).toHaveCount(0);
  const retryId = /\/executions\/([0-9a-f-]{36})$/.exec(page.url())?.[1] ?? '';
  const delivered = await recordKeys(page, copy.apiOrigin, retryId, 'ok');
  for (const key of failed) {
    expect(
      delivered.some((record) => record.record_key.nota_id === key.nota_id && record.record_key.item_seq === key.item_seq),
      `o registro ${key.nota_id}/${key.item_seq} de CIM é entregue`,
    ).toBe(true);
  }
  // The execution of origin does not change: the same records with error.
  expect((await recordKeys(page, copy.apiOrigin, origin.id, 'error')).length, 'a execução de origem não muda').toBe(errors.length);
});
