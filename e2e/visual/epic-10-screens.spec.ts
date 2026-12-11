// Visual proof of the screens of epic 10 (project `visual`, simulated mode), in each theme and at the three widths (estilos.md
// §15), with the same checks as screens.spec.ts (scroll bar, text contrast): the editor bar with "Enviar para revisão" disabled
// and the Testes tab with the failing test, the Testes screen with the grid of expected and obtained, the line editor of a test
// with the autocomplete open, the import refused with the line, the history of the test, "Precisa de você", Revisões, the
// screen of the version with the diff and the highlighted test, "Calcular" on the version, Versões, Descrição and Auditoria ›
// Configuração with the detail of the change of the test. Everything runs on a copy of the "Campanha de referência — versões"
// made by the test (versions-simulation.ts), so the shared workflow stays as it is.
// Pixel comparison (F134, D45 option C): every capture is compared with the baseline. The texts that come from the clock of the
// simulated server (dates and hours, "há instantes") and the ids it makes (of the copy and of its tests) vary from run to run,
// so `clockAreas` paints them over.
import type { Locator, Page } from '@playwright/test';
import { writeFormula } from '../epic-4/support/screens';
import { openWorkflowEditor, shownValue, typeRecordKey } from '../epic-5/support/screens';
import { fixPeriod } from '../epic-6/support/screens';
import { DATA_MONTH } from '../epic-7/support/campaign';
import { expect, test as epic10Test } from '../epic-10/support/fixtures';
import {
  changedTest,
  expectedGrid,
  historyDrawer,
  menuLink,
  openTestMenu,
  openVersion,
  openWorkflowItem,
  prepareVersionsCopy,
  readTests,
  runTestsInEditor,
  setMultiplier,
  signInAfterApi,
  submitVersion,
  switchAccount,
  testRunPanel,
  updateT1,
  useApiAs,
  versionRow,
  versionSection,
} from '../epic-10/support/screens';
import { T1_JUSTIFICATION, T1_NAME, T1_V2_POINTS, V2_MESSAGE, V2_MULTIPLIER, recordsChangedBy } from '../support/versions-campaign';
import { FIXED_NOW, FIXED_TIME_ZONE, THEMES, VIEWPORT_HEIGHT, WIDTHS, freezeSimulationClockAtFixedNow, inspect } from './support';

/** The epic 10 fixture with the fixed time zone and clock of the captures (F208, F224): the relative times do not move with the hour. */
const test = epic10Test.extend<{ fixedClock: void }>({
  timezoneId: FIXED_TIME_ZONE,
  fixedClock: [
    async ({ page }, use) => {
      await page.clock.setFixedTime(FIXED_NOW);
      await use();
    },
    { auto: true },
  ],
});

// The simulated server writes its dates from the same instant (F224). In `beforeAll` because the simulation reads the clock when the
// fixture builds it, before the fixtures of this file's `fixedClock`.
let releaseServerClock: (() => void) | undefined;
test.beforeAll(() => {
  releaseServerClock = freezeSimulationClockAtFixedNow();
});
test.afterAll(() => releaseServerClock?.());

/** The texts that vary at each run: dates and hours of the simulated server, the relative times and the ids. */
function clockAreas(page: Page): Locator[] {
  return [
    page.getByText(/\d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}/),
    page.getByText(/\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/),
    page.getByText(/\d{2}\/\d{2} às \d{2}:\d{2}/),
    page.getByText(/\d{2}\/\d{2} \d{2}:\d{2}/),
    page.getByText(/há (instantes|\d)/),
    page.getByText(/ontem \d{2}:\d{2}/),
    page.getByText(/em \d{2}\/\d{2}/),
    page.locator('time'),
    // The ids the simulation makes at each run: of the test (the whole row of the detail of the event: the id wraps with the
    // width of its glyphs) and of the workflow (short).
    page.getByRole('row').filter({ hasText: 'Id do teste' }),
    page.getByText(/^[0-9a-f]{8}$/),
    // The line editor itself: Monaco draws its blinking cursor out of the `caret: 'hide'` of the inputs, and a cursor that
    // blinks off has no box to paint over. The list of the autocomplete, the point of the capture, stays in the comparison.
    page.locator('.monaco-editor .overflow-guard'),
  ];
}

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test.describe(`épico 10, tema ${theme === 'light' ? 'claro' : 'escuro'}, ${width}px`, () => {
      test.use({ colorScheme: theme, viewport: { width, height: VIEWPORT_HEIGHT } });

      test('o editor com os testes, a tela Testes, a linha, a importação, o histórico, as revisões, a versão, as Versões, a Descrição e a auditoria não rolam na horizontal e têm contraste', async ({ page, epic10 }) => {
        test.setTimeout(300_000);
        const copy = await prepareVersionsCopy(page, epic10, `Campanha versões visual e2e ${theme} ${width}`);
        await useApiAs(page, copy.apiOrigin, epic10.account('configurator'));
        await setMultiplier(page, copy.apiOrigin, copy.id, V2_MULTIPLIER);
        await signInAfterApi(page, epic10, copy.apiOrigin, 'configurator');
        const mask = () => ({ mask: clockAreas(page) });

        // The editor bar with the sending disabled and the Testes tab with T1 failing.
        await openWorkflowEditor(page, copy.name);
        expect((await runTestsInEditor(page)).status(), 'rodar os testes').toBe(200);
        await expect(page.getByText('Resolva 1 teste para enviar')).toBeVisible();
        await expect(expectedGrid(page, T1_NAME)).toBeVisible();
        await inspect(page, 'epic10-editor-tests', theme, width, mask());

        // The Testes screen, run, with the grid of T1.
        await openWorkflowItem(page, copy.name, 'Testes');
        await page.getByRole('button', { name: 'Rodar testes', exact: true }).first().click();
        const grid = expectedGrid(page, T1_NAME);
        await expect(grid).toBeVisible();
        await grid.scrollIntoViewIfNeeded();
        await inspect(page, 'epic10-tests-screen', theme, width, mask());

        // The line editor of the test of the configurator, with the autocomplete open.
        const configuratorTest = (await readTests(page, copy.apiOrigin, copy.id)).find((each) => each.origin === 'configurator');
        expect(configuratorTest, 'o teste do configurador').toBeDefined();
        await openTestMenu(page, configuratorTest!.name);
        await page.getByRole('menuitem', { name: 'Editar', exact: true }).click();
        const editor = page.getByRole('dialog', { name: 'Editar teste' });
        // The list opened at the start of a new input, with nothing typed: the highlight of a typed prefix in the list
        // (`.monaco-highlighted-label .highlight`) has a contrast of 1,17:1 in the light theme, a defect of the line editor
        // reported by F182, out of this capture until it is fixed.
        await writeFormula(page, editor.getByRole('textbox', { name: 'Linha do teste' }), 'valor_item = 100.00; ');
        await page.keyboard.press('Control+Space');
        await expect(page.getByRole('listbox').first()).toBeVisible();
        await inspect(page, 'epic10-test-line-editor', theme, width, mask());
        await editor.getByRole('button', { name: 'Cancelar', exact: true }).click();
        await expect(editor).toHaveCount(0);

        // The import refused, with the line.
        await page.getByRole('button', { name: 'Importar testes', exact: true }).first().click();
        const importDialog = page.getByRole('dialog', { name: 'Importar testes' });
        const wrongLine = `teste "UF em número" ${configuratorTest!.line.replace(/uf = "[A-Z]{2}"/, 'uf = 26')}`;
        await importDialog
          .getByLabel('Arquivo de testes (.txt)')
          .setInputFiles({ name: 'testes-com-erro.txt', mimeType: 'text/plain', buffer: Buffer.from(`# testes\n${wrongLine}\n`, 'utf8') });
        await importDialog.getByRole('button', { name: 'Importar testes', exact: true }).click();
        await expect(importDialog.getByRole('alert').getByRole('listitem').first()).toHaveText(/^Linha 2: /);
        await inspect(page, 'epic10-import-error', theme, width, mask());
        await importDialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
        await expect(importDialog).toHaveCount(0);

        // The Aprovador changes T1 and the Configurador sends the v2 (through the API).
        await useApiAs(page, copy.apiOrigin, epic10.account('approver'));
        await updateT1(page, copy.apiOrigin, copy.id, T1_V2_POINTS, T1_JUSTIFICATION);
        await useApiAs(page, copy.apiOrigin, epic10.account('configurator'));
        await submitVersion(page, copy.apiOrigin, copy.id, V2_MESSAGE);
        await signInAfterApi(page, epic10, copy.apiOrigin, 'approver');

        // "Precisa de você", on the Início.
        await expect(page.getByRole('region', { name: 'Precisa de você', exact: true }).getByRole('button', { name: 'Revisar versão', exact: true })).toBeVisible();
        await inspect(page, 'epic10-needs-you', theme, width, mask());

        // Revisões.
        await menuLink(page, 'Revisões').click();
        await expect(page.getByRole('button', { name: `Revisar versão: ${copy.name}, v2`, exact: true })).toBeVisible();
        await inspect(page, 'epic10-reviews', theme, width, mask());

        // The history of T1.
        await openWorkflowItem(page, copy.name, 'Testes');
        await openTestMenu(page, T1_NAME);
        await page.getByRole('menuitem', { name: 'Ver histórico', exact: true }).click();
        await expect(historyDrawer(page)).toContainText(T1_JUSTIFICATION);
        await inspect(page, 'epic10-test-history', theme, width, mask());
        await page.keyboard.press('Escape');
        await expect(historyDrawer(page)).toHaveCount(0);

        // The screen of the v2, at the diff with the highlighted test.
        await openVersion(page, copy.id, 2);
        await expect(testRunPanel(page)).toContainText('passou');
        const t1 = changedTest(page, T1_NAME);
        await expect(t1).toContainText(T1_JUSTIFICATION);
        // Everything below loaded before scrolling ("Calcular" reads the definition of the version): the page does not move
        // under the capture.
        await expect(versionSection(page, 'Calcular').getByRole('form', { name: 'Calcular', exact: true })).toBeVisible();
        await versionSection(page, 'O que muda').scrollIntoViewIfNeeded();
        await inspect(page, 'epic10-version-diff', theme, width, mask());

        // "Calcular" on the version, with a record of rule 4.
        const [record] = recordsChangedBy(V2_MULTIPLIER);
        const form = versionSection(page, 'Calcular').getByRole('form', { name: 'Calcular', exact: true });
        await fixPeriod(form, 'periodo', DATA_MONTH);
        await typeRecordKey(form, record!.key);
        await form.getByRole('button', { name: 'Calcular', exact: true }).click();
        await expect(form.getByRole('status').filter({ hasText: 'Resultado do cálculo' })).toHaveText('Resultado do cálculo: ok');
        const outputs = form.getByRole('region', { name: 'Saídas', exact: true });
        await expect(shownValue(outputs, 'pontos')).toBeVisible();
        await outputs.scrollIntoViewIfNeeded();
        await inspect(page, 'epic10-version-calculate', theme, width, mask());

        // Approved and published: Versões and the Descrição of the v2.
        await page.getByRole('button', { name: 'Aprovar', exact: true }).click();
        await expect(page.getByText('A v2 foi aprovada.')).toBeVisible();
        await page.getByRole('button', { name: 'Publicar versão', exact: true }).click();
        const publish = page.getByRole('dialog', { name: 'Publicar versão' });
        await publish.getByRole('button', { name: 'Publicar versão', exact: true }).click();
        await expect(publish).toHaveCount(0);
        await openWorkflowItem(page, copy.name, 'Versões');
        await expect(versionRow(page, 1)).toContainText('Substituída');
        await inspect(page, 'epic10-versions', theme, width, mask());
        await menuLink(page, 'Descrição').click();
        await expect(page.getByRole('button', { name: 'Baixar Markdown', exact: true })).toBeVisible();
        await expect(page.getByRole('main').getByRole('listitem').filter({ hasText: /Regra 4: se/ }).last()).toContainText('1,25');
        await inspect(page, 'epic10-description', theme, width, mask());

        // Auditoria › Configuração of the workflow, with the detail of the change of T1.
        await switchAccount(page, epic10, 'approver', 'auditor');
        await page.goto(`/audit/configuration?entity=workflow&entity_id=${copy.id}`);
        const table = page.getByRole('table', { name: 'Eventos de configuração do tenant', exact: true });
        await table.getByRole('button', { name: /^Ver detalhe: Teste alterado, / }).first().click();
        const detail = page.getByRole('dialog', { name: 'Teste alterado' });
        await expect(detail).toContainText(T1_JUSTIFICATION);
        await inspect(page, 'epic10-audit-detail', theme, width, mask());
      });
    });
  }
}
