// Epic 12 · roteiro 8 to 10 (global plan): the v2 of the function is published (rule 4 of Multiplicador at 1.25). In the editor of the
// copy that uses the v1, the node says "v2 disponível" and the properties show the notice with the message. **Simular com a v2**
// shows only the records of rule 4 changing, with the points before and after, delivers nothing (the CSV of the period is the
// one of the v1) and leaves the draft on the v1. **Atualizar para a v2** pins the new version; the copy is sent for review and its
// diff says "Pontuação: o componente passou da v1 para a v2.". Then the Overview of the function shows the **Usado em** with the
// copy and the old version marked. On a copy made by the test (e2e/epic-12/support/screens.ts); the keys of rule 4 are the ones of
// `expected_reprocessing.csv` of the backend in real mode.
import { suffix } from '../epic-2/support/screens';
import { properties } from '../epic-4/support/screens';
import { openWorkflowEditor } from '../epic-5/support/screens';
import { fixPeriod } from '../epic-6/support/screens';
import { DATA_MONTH } from '../epic-7/support/campaign';
import { csvByColumn } from '../epic-9/support/screens';
import { diffChange, openVersion, signInAfterApi } from '../epic-10/support/screens';
import { changeCount, diffRow, diffSummary, openExecution } from '../epic-11/support/screens';
import { expect, test } from './support/fixtures';
import { GROUP_NAME, instanceNode, newVersionNotice, preparePublishedPair, publishFunctionV2, rule4Changes } from './support/screens';
import { V2_MESSAGE } from '../support/versions-campaign';

test('a v2 da função avisa a cópia, simula só a regra 4 sem entregar, atualiza e o diff diz que o componente passou da v1 para a v2', async ({ page, epic12 }) => {
  test.setTimeout(epic12.mode === 'real' ? 600_000 : 180_000);
  const { copy, made, batch } = await preparePublishedPair(page, epic12, `Campanha nova versão e2e ${suffix()}`);
  const delivered = await csvByColumn(page, await openExecution(page, batch.id, copy.name));
  const v2 = await publishFunctionV2(page, epic12, copy.apiOrigin, made.functionId);
  expect(v2).toBe(2);
  await signInAfterApi(page, epic12, copy.apiOrigin, 'configurator');
  await openWorkflowEditor(page, copy.name);

  await test.step('o nó diz "v2 disponível" e as propriedades mostram a faixa da versão nova, com a mensagem', async () => {
    await expect(instanceNode(page).getByText('v2 disponível')).toBeVisible();
    await instanceNode(page).click();
    const notice = newVersionNotice(page);
    await expect(notice.getByText(new RegExp(`^Há uma versão nova de ${made.functionName}: v2`))).toBeVisible();
    await expect(notice.getByText(`Mensagem: ${V2_MESSAGE}`)).toBeVisible();
    await expect(notice.getByRole('button', { name: 'Simular com a v2', exact: true })).toBeEnabled();
    await expect(notice.getByRole('button', { name: 'Atualizar para a v2', exact: true })).toBeEnabled();
  });

  await test.step('Simular com a v2 mostra só os registros da regra 4, com o valor antigo e o novo, e nada é entregue', async () => {
    await newVersionNotice(page).getByRole('button', { name: 'Simular com a v2', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Simular' });
    await expect(dialog.getByText(`${GROUP_NAME}: v1 → v2 só nesta simulação`)).toBeVisible();
    await fixPeriod(dialog, 'periodo', DATA_MONTH);
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await expect(page).toHaveURL(/\/executions\/[0-9a-f-]{36}$/);
    await expect(diffSummary(page)).toBeVisible({ timeout: epic12.mode === 'real' ? 120_000 : 20_000 });
    const changed = rule4Changes(epic12.mode);
    expect(changed.length, 'a regra 4 muda alguns registros de fevereiro').toBeGreaterThan(0);
    await expect(diffSummary(page)).toContainText(changeCount(changed.length));
    for (const record of changed) {
      const row = diffRow(page, record.key, 'Muda');
      await expect(row).toContainText(record.before.replace('.', ','));
      await expect(row).toContainText(record.after.replace('.', ','));
    }
    // Nothing was delivered: the CSV of the period is still the one of the batch of the v1, and the draft is still on the v1.
    expect(await csvByColumn(page, await openExecution(page, batch.id, copy.name))).toEqual(delivered);
    await openWorkflowEditor(page, copy.name);
    await instanceNode(page).click();
    await expect(properties(page).getByRole('combobox', { name: 'Versão', exact: true })).toContainText('v1');
  });

  await test.step('Atualizar para a v2 fixa a versão nova e o envio mostra o diff do componente', async () => {
    await newVersionNotice(page).getByRole('button', { name: 'Atualizar para a v2', exact: true }).click();
    await expect(page.getByText('Atualizado para a v2.')).toBeVisible();
    await expect(properties(page).getByRole('combobox', { name: 'Versão', exact: true })).toContainText('v2');
    await page.getByRole('button', { name: 'Enviar para revisão', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Enviar para revisão' });
    await dialog.getByRole('textbox', { name: 'Mensagem' }).fill('Usa a v2 da pontuação.');
    await dialog.getByRole('button', { name: 'Enviar para revisão', exact: true }).click();
    await expect(page.getByText('Versão 3 enviada para revisão.')).toBeVisible();
    await signInAfterApi(page, epic12, copy.apiOrigin, 'approver');
    await openVersion(page, copy.id, 3);
    await expect(diffChange(page, `${GROUP_NAME}: o componente passou da v1 para a v2.`)).toBeVisible();
  });

  await test.step('a Visão geral da função mostra a Interface e o Usado em, com a cópia na versão antiga marcada', async () => {
    await page.goto(`/workflows/${made.functionId}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Interface' })).toBeVisible();
    const usedIn = page.getByRole('region', { name: 'Usado em' });
    const row = usedIn.getByRole('row').filter({ hasText: copy.name });
    // The draft of the copy is on the v2; its published version is still on the v1, marked as an old one.
    await expect(row).toContainText(GROUP_NAME);
    await expect(row).toContainText('v2');
    await expect(row).toContainText('v1 · há uma mais nova');
  });
});
