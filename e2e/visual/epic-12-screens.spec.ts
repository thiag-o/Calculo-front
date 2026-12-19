// Visual proof of the screens of epic 12 (project `visual`, simulated mode), in each theme and at the three widths (estilos.md §15),
// with the same checks as screens.spec.ts (scroll bar, text contrast): the dialog **Novo workflow** with the type, the editor of a
// workflow função, the instance on the canvas without version (**Expandir** is off there), collapsed and expanded, the dialog **Componentizar**, the properties
// of the instance with the band of the new version, the dialog **Inserir componente**, the Overview of the function (Interface and
// Usado em) and the nested trace of **Calcular**. Everything runs on copies made by the test (e2e/epic-12/support/screens.ts), so the
// shared workflows stay as they are.
// Pixel comparison (F134, D45 option C): the texts that come from the clock of the simulated server (dates, hours, "há instantes",
// "publicada em dd/mm") and the ids vary from run to run, so `clockAreas` paints them over.
import type { Locator, Page } from '@playwright/test';
import { canvas, properties } from '../epic-4/support/screens';
import { canvasNode, openBottomTab, openWorkflowEditor, typeRecordKey, unitRunForm } from '../epic-5/support/screens';
import { DATA_MONTH } from '../epic-6/support/campaign';
import { fixPeriod } from '../epic-6/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import { test as epic12Test, expect } from '../epic-12/support/fixtures';
import {
  GROUP_NAME,
  KEY,
  componentizeDialog,
  componentizeThroughApi,
  insertComponentButton,
  instanceNode,
  newVersionNotice,
  prepareBatchWithoutGroup,
  prepareComponentizeCopy,
  prepareComponentizedCopy,
  preparePublishedPair,
  publishFunctionV2,
} from '../epic-12/support/screens';
import { clockAreas } from './clock-areas';
import { FIXED_CLOCK_FIXTURES, THEMES, VIEWPORT_HEIGHT, WIDTHS, inspect } from './support';

/** The epic 12 fixture with the fixed time zone and clock of the captures (ADR 0094): the relative times do not move with the hour. */
const test = epic12Test.extend(FIXED_CLOCK_FIXTURES);

/** The areas of `clockAreas` that do not touch the open dialog: a mask is painted over everything, also over the dialog. */
async function outside(page: Page, dialog: Locator): Promise<{ mask: Locator[] }> {
  const box = await dialog.boundingBox();
  if (!box) throw new Error('O diálogo da captura não está na tela.');
  const mask: Locator[] = [];
  for (const area of clockAreas(page)) {
    const count = await area.count();
    for (let index = 0; index < count; index += 1) {
      const each = area.nth(index);
      const where = await each.boundingBox();
      if (!where) continue;
      const crosses = where.x < box.x + box.width && where.x + where.width > box.x && where.y < box.y + box.height && where.y + where.height > box.y;
      if (!crosses) mask.push(each);
    }
  }
  return { mask };
}

/** The autosave of the draft is over (the bar says "Salvando…" while it runs): the capture does not catch it halfway. */
async function saved(page: Page): Promise<void> {
  await expect(page.getByText(/Salvando/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Enviar para revisão', exact: true })).toBeEnabled();
}

/**
 * Below 1440px these captures are about something else than the bar of the editor: they keep the rest of the page and leave the bar
 * out (the bar has its own photos, `editor-bar.spec.ts`). The cut is at the bottom edge of the bar, wherever it is: 48px when the
 * bar fits on a line, taller when it wraps in two (estilos §15, F234). Nothing in the page is changed; the other checks still look at
 * the whole page.
 */
async function withoutBarBelow1440(page: Page): Promise<{ clip?: { x: number; y: number; width: number; height: number } }> {
  const size = page.viewportSize()!;
  if (size.width >= 1440) return {};
  const barBottom = await page.locator('.fc-editor-bar').evaluate((bar) => Math.round(bar.getBoundingClientRect().bottom));
  return { clip: { x: 0, y: barBottom, width: size.width, height: size.height - barBottom } };
}

/** How far the page itself scrolls past the window, in both directions (0 and 0: the page does not scroll). */
async function pageScroll(page: Page): Promise<{ horizontal: number; vertical: number }> {
  return page.evaluate(() => {
    const root = document.documentElement;
    return { horizontal: root.scrollWidth - window.innerWidth, vertical: root.scrollHeight - window.innerHeight };
  });
}

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test.describe(`épico 12, tema ${theme === 'light' ? 'claro' : 'escuro'}, ${width}px`, () => {
      test.use({ colorScheme: theme, viewport: { width, height: VIEWPORT_HEIGHT } });

      test('o Novo workflow com o tipo, o Componentizar, o nó sem versão não rolam na horizontal e têm contraste', async ({ page, epic12 }) => {
        test.setTimeout(300_000);
        const copy = await prepareComponentizeCopy(page, epic12, `Campanha componentizar visual e2e ${theme} ${width}`);
        await signInAfterApi(page, epic12, copy.apiOrigin, 'configurator');
        const mask = () => ({ mask: clockAreas(page) });

        // The dialog Novo workflow, with the type (Função chosen).
        await page.goto('/workflows');
        await page.getByRole('button', { name: 'Novo workflow', exact: true }).first().click();
        const create = page.getByRole('dialog', { name: 'Novo workflow' });
        await create.getByRole('textbox', { name: 'Nome', exact: true }).fill('Dobro do valor');
        await create.getByRole('radiogroup', { name: 'Tipo' }).getByRole('radio', { name: 'Função' }).click();
        await inspect(page, 'epic12-new-workflow', theme, width, await outside(page, create));
        await create.getByRole('button', { name: 'Cancelar', exact: true }).click();
        await expect(create).toHaveCount(0);

        // The dialog Componentizar, with the preview of the interface.
        await openWorkflowEditor(page, copy.name);
        await canvasNode(page, GROUP_NAME, 'Grupo').click();
        await properties(page).getByRole('button', { name: 'Componentizar', exact: true }).click();
        const dialog = componentizeDialog(page);
        await expect(dialog.getByRole('region', { name: 'Interface do componente' })).toContainText('valor_item');
        await dialog.getByRole('textbox', { name: 'Nome do workflow função' }).fill('Pontuação visual');
        await inspect(page, 'epic12-componentize-dialog', theme, width, { ...(await outside(page, dialog)), ...(await withoutBarBelow1440(page)) });
        await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
        await expect(dialog).toHaveCount(0);

        // The instance without version (the group was componentized through the API), collapsed and expanded.
        await componentizeThroughApi(page, copy, 'Pontuação visual');
        await page.reload();
        await expect(instanceNode(page)).toBeVisible();
        await instanceNode(page).click();
        await expect(properties(page).getByRole('combobox', { name: 'Versão', exact: true })).toBeVisible();
        await inspect(page, 'epic12-instance-no-version', theme, width, { ...(mask()), ...(await withoutBarBelow1440(page)) });
      });

      test('a função no editor e na Visão geral, a faixa da versão nova, o nó recolhido e expandido e o Calcular aninhado não rolam na horizontal e têm contraste', async ({ page, epic12 }) => {
        test.setTimeout(420_000);
        const { copy, made } = await preparePublishedPair(page, epic12, `Campanha componente visual e2e ${theme} ${width}`);
        await publishFunctionV2(page, epic12, copy.apiOrigin, made.functionId);
        await signInAfterApi(page, epic12, copy.apiOrigin, 'configurator');
        const mask = () => ({ mask: clockAreas(page) });

        // The editor of the function: the layers "Entradas do componente" and "Saídas do componente".
        await page.goto(`/workflows/${made.functionId}/editor`);
        await expect(page.getByText('Entradas do componente').first()).toBeVisible();
        await inspect(page, 'epic12-function-editor', theme, width, { ...(mask()), ...(await withoutBarBelow1440(page)) });

        // The Overview of the function: Interface and Usado em (the copy on the v1, the v2 already published).
        await page.goto(`/workflows/${made.functionId}`);
        const usedIn = page.getByRole('region', { name: 'Usado em', exact: true });
        await expect(usedIn.getByRole('row').filter({ hasText: copy.name })).toBeVisible();
        await inspect(page, 'epic12-function-overview', theme, width, mask());

        // The properties of the instance with the band of the new version.
        await page.goto(`/workflows/${copy.id}/editor`);
        await instanceNode(page).click();
        await expect(newVersionNotice(page)).toBeVisible();
        // The list of the inputs of the instance does not make the page scroll, at any width (D311: the hidden label of each variable
        // field used to hang outside the scroll box of the properties and pushed the end of the document down, 957px over 900).
        expect(await pageScroll(page), 'a página não rola com as propriedades da instância abertas').toEqual({ horizontal: 0, vertical: 0 });
        await inspect(page, 'epic12-instance-new-version', theme, width, { ...(mask()), ...(await withoutBarBelow1440(page)) });

        // The instance collapsed and expanded (the blocks of the v1, read only).
        const toggle = instanceNode(page).getByRole('button', { name: /^(Expandir|Recolher)$/ });
        if ((await toggle.getAttribute('aria-expanded')) === 'true') await toggle.click();
        await expect(toggle).toHaveAccessibleName('Expandir');
        await saved(page);
        expect(await pageScroll(page), 'a página não rola com a instância recolhida').toEqual({ horizontal: 0, vertical: 0 });
        await inspect(page, 'epic12-instance-collapsed', theme, width, { ...(mask()), ...(await withoutBarBelow1440(page)) });
        await toggle.click();
        await expect(toggle).toHaveAccessibleName('Recolher');
        await expect(canvas(page).getByText('Para mudar, abra o componente.')).toBeVisible();
        await saved(page);
        expect(await pageScroll(page), 'a página não rola com a instância expandida').toEqual({ horizontal: 0, vertical: 0 });
        await inspect(page, 'epic12-instance-expanded', theme, width, { ...(mask()), ...(await withoutBarBelow1440(page)) });

        // Calcular: the nested trace of the record (10, 2).
        await openBottomTab(page, 'Calcular');
        const form = unitRunForm(page);
        await fixPeriod(form, 'periodo', DATA_MONTH);
        await typeRecordKey(form, KEY);
        await form.getByRole('button', { name: 'Calcular', exact: true }).click();
        await expect(form.getByRole('status').filter({ hasText: 'Resultado do cálculo' })).toHaveText('Resultado do cálculo: ok');
        await expect(form.getByRole('list', { name: `Blocos de ${GROUP_NAME}` })).toBeVisible();
        await form.scrollIntoViewIfNeeded();
        await inspect(page, 'epic12-nested-trace', theme, width, { ...(mask()), ...(await withoutBarBelow1440(page)) });
      });

      test('o Inserir componente com a lista dos componentes não rola na horizontal e tem contraste', async ({ page, epic12 }) => {
        test.setTimeout(300_000);
        const { made } = await prepareComponentizedCopy(page, epic12, `Campanha fonte visual e2e ${theme} ${width}`);
        const batch = await prepareBatchWithoutGroup(page, epic12, `Campanha inserir visual e2e ${theme} ${width}`);
        await signInAfterApi(page, epic12, batch.apiOrigin, 'configurator');
        await openWorkflowEditor(page, batch.name);
        await insertComponentButton(page).click();
        const dialog = page.getByRole('dialog', { name: 'Inserir componente' });
        await expect(dialog.getByRole('list', { name: 'Componentes' }).getByRole('button', { name: new RegExp(`^${made.functionName}`) })).toBeVisible();
        await inspect(page, 'epic12-insert-component', theme, width, { ...(await outside(page, dialog)), ...(await withoutBarBelow1440(page)) });
      });
    });
  }
}
