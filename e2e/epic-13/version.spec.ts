// Epic 13, flow of the v2 of the origin (test script, steps 11 and 12): the closing says "v2 disponível", is updated, sent,
// approved and published with the diff of the dependency; the next batch says the origin runs without delivering, its result
// changes notes 7 to 11 and the origin gets no new delivery.
import type { Page } from '@playwright/test';
import { draftSaved } from '../epic-4/support/screens';
import { versionSection } from '../epic-10/support/screens';
import { expect, test } from './support/fixtures';
import { deliveredLines, dependenciesSection, dependencyGroup, finishRuns, newestOriginMode, noteValues, openClosingTrigger, origins, total, totals } from './support/screens';

/** The notes the v2 of the origin changes, with their new points (reference campaign, rule 20). */
const V2_POINTS = { '7': '43.98', '8': '169.46', '9': '129.41', '10': '123.01', '11': '109.47' };

async function runClosing(page: Page, pair: { closingId: string; originName: string; closingName: string; originId: string }): Promise<void> {
  const dialog = await openClosingTrigger(page, pair);
  await expect(origins(dialog)).toContainText(pair.originName);
  await dialog.getByRole('button', { name: 'Executar lote', exact: true }).click();
  const overlap = dialog.getByRole('button', { name: 'Executar mesmo assim', exact: true });
  await expect(overlap.or(dependenciesSection(page))).toBeVisible();
  if (await overlap.isVisible()) await overlap.click();
  await expect(dependenciesSection(page)).toContainText(pair.originName);
}

test('a v2 da origem: o aviso, atualizar, o diff e a origem roda sem entregar nem ganhar revisão', async ({ page, epic13 }) => {
  test.setTimeout(480_000);
  const pair = await epic13.pair();
  epic13.simulation?.declareDependency();
  let first: Record<string, (string | undefined)[]> = {};

  await test.step('o primeiro lote entrega a origem e o fechamento', async () => {
    await epic13.enter(page, 'admin');
    await runClosing(page, pair);
    await finishRuns(page, epic13, epic13.apiOrigin());
    await expect(total(page, 'Bloqueados')).toContainText('2', { timeout: 15_000 });
    first = noteValues(await deliveredLines(page));
  });

  await epic13.publishOriginV2(page, pair);

  await test.step('o editor mostra "v2 disponível" e Atualizar para a v2 grava a nova versão', async () => {
    await epic13.enter(page, 'admin');
    await page.goto(`/workflows/${pair.closingId}/editor`);
    await page.locator('.react-flow__pane').click({ position: { x: 10, y: 10 } });
    await expect(dependencyGroup(page)).toContainText('v2 disponível');
    const saved = draftSaved(page, (definition) => definition.dependencies?.[0]?.version === 2);
    await dependencyGroup(page).getByRole('button', { name: 'Atualizar para a v2', exact: true }).click();
    await saved;
    await expect(dependencyGroup(page)).not.toContainText('v2 disponível');
    if (epic13.simulation) expect(epic13.simulation.savedDefinition().dependencies?.[0]?.version).toBe(2);
  });

  await test.step('enviar, o diff diz v1 para v2, aprovar e publicar', async () => {
    await page.getByRole('button', { name: 'Enviar para revisão', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Enviar para revisão' });
    await dialog.getByRole('textbox', { name: 'Mensagem' }).fill('Origem na v2');
    await dialog.getByRole('button', { name: 'Enviar para revisão', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await page.goto(`/workflows/${pair.closingId}/versions/2`);
    await expect(versionSection(page, 'O que muda')).toContainText('a dependência passou da v1 para a v2');
    await page.getByRole('button', { name: 'Aprovar', exact: true }).click();
    await expect(page.getByText('A v2 foi aprovada.')).toBeVisible();
    await page.getByRole('button', { name: 'Publicar versão', exact: true }).click();
    const publish = page.getByRole('dialog', { name: 'Publicar versão' });
    await publish.getByRole('button', { name: 'Publicar versão', exact: true }).click();
    await expect(publish).toHaveCount(0);
  });

  await test.step('o lote da v2: a origem roda sem entregar e as notas 7 a 11 mudam', async () => {
    const dialog = await openClosingTrigger(page, pair);
    await expect(origins(dialog)).toContainText('Vai rodar sem entregar.');
    await dialog.getByRole('button', { name: 'Executar lote', exact: true }).click();
    await dialog.getByRole('button', { name: 'Executar mesmo assim', exact: true }).click();
    await expect(dependenciesSection(page)).toContainText(pair.originName);
    await finishRuns(page, epic13, epic13.apiOrigin());
    await expect(total(page, 'Bloqueados')).toContainText('2', { timeout: 15_000 });
    // Only the notes 7 to 11 change; the other 13 stay as in the first batch.
    const changed = Object.fromEntries(Object.entries(V2_POINTS).map(([note, points]) => [note, [points, first[note]![1]]]));
    expect(noteValues(await deliveredLines(page))).toEqual({ ...first, ...changed });
  });

  await test.step('a execução nova da origem não entrega: sem fase de Entrega, sem CSV e, assim, sem revisão nova', async () => {
    const [newest] = await epic13.executionsOf(page, pair.originId);
    await page.goto(`/executions/${newest!}`);
    await expect(page.getByRole('heading', { level: 1, name: pair.originName, exact: true })).toBeVisible();
    await expect(totals(page)).toBeVisible();
    const phases = page.getByRole('region', { name: 'Fases', exact: true });
    await expect(phases).toContainText('Cálculo');
    await expect(phases).not.toContainText('Entrega');
    await expect(page.getByRole('button', { name: 'Baixar CSV', exact: true })).toHaveCount(0);
    expect(await newestOriginMode(page, epic13, epic13.apiOrigin(), pair.originId)).toBe('dependency');
  });
});
