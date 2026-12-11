// Visual proof of the screens of epic 9 (project `visual`, simulated mode), in each theme and at the three widths (estilos.md
// §15), with the same checks as screens.spec.ts (scroll bar, text contrast): the properties of the Estado block "Orçamento", the
// dialog of a new state (by key, with the fixed value), the "Prévia" with the line of the state, "Calcular" of (1, 1) with the
// node of the state, the panel of a run waiting for the lock ("Aguardando estado") and the panel with the section Estado, the
// list of Estados, the screen of a state with the statement, the modal "Ajustar valor" and the screen of a cascade simulation.
// Everything runs on a copy of the budget with a new state of fixed initial value 2.500,00, run twice in parallel (one waits
// for the other), so the shared workflow stays as it is.
// Pixel comparison (F134, D45 option C): the screens are compared with the baseline. The texts that come from the clock of the
// simulated server (dates and hours, "há instantes") and the ids of the executions vary from run to run, so `clockAreas` paints
// them over; the note of the wait is painted over whole, because the id in the middle of it moves the words after it, and the
// title of a step of the cascade gets a fixed width under the paint, for the same reason. The statement has fixed column widths
// (statement.css), so `epic9-state-detail` and `epic9-adjust` (the modal over the same screen) are compared too: every capture of
// this spec is compared.
import type { Locator, Page } from '@playwright/test';
import { openBottomTab, openEditor, previewPanel, runPreview, traceBlock } from '../epic-5/support/screens';
import { fixPeriod } from '../epic-6/support/screens';
import { executionPanel, openWorkflow } from '../epic-7/support/screens';
import { calculateRecord } from '../epic-8/support/screens';
import { BUDGET_BLOCK, BUDGET_WORKFLOW, DATA_MONTH } from '../epic-9/support/campaign';
import { expect, test as epic9Test } from '../epic-9/support/fixtures';
import {
  adjustDialog,
  canvasToolbar,
  cascadeDialog,
  cascadeResult,
  copyWithNewState,
  currentValueBox,
  expectCascadeDone,
  expectStatus,
  openStates,
  outputField,
  previewStateLine,
  ruleField,
  simulateCascade,
  stateLayer,
  stateProperties,
  stateRow,
  stateSection,
  statesTable,
  triggerBatch,
  waitNote,
} from '../epic-9/support/screens';
import { FIXED_CLOCK_FIXTURES, THEMES, VIEWPORT_HEIGHT, WIDTHS, inspect } from './support';

// The browser clock and the simulated server clock stop at the same instant (F225): the relative texts ("Salvo há 1 h", "há 2 min",
// "ontem") and the dates the simulation writes do not depend on the machine's date and hour.
const test = epic9Test.extend(FIXED_CLOCK_FIXTURES);

/** The texts that vary at each run: dates and hours of the simulated server, relative times and the ids of the executions. */
function clockAreas(page: Page): Locator[] {
  return [
    page.getByText(/\d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}/),
    page.getByText(/\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/),
    page.getByText(/\d{2}\/\d{2} às \d{2}:\d{2}/),
    page.getByText(/\d{2}\/\d{2} \d{2}:\d{2}/),
    page.getByText(/há (instantes|\d)/),
    page.locator('time'),
    page.getByText(/^\d+[hms]( \d+[ms])?$/),
    page.getByText(/^(Execução )?[0-9a-f]{6,8}( ·|$)/),
    page.getByRole('button', { name: /^[0-9a-f]{6}$/ }),
  ];
}

/**
 * The Origem ("Execução 3f2a1c") and Quando cells of the statement, whole: the column widths are fixed, but the button and the
 * time inside them are as wide as their text, and the paint over the text alone would change width with the id and the hour. By
 * class, not by role: behind the modal the table is out of the accessibility tree.
 */
const statementVaryingCells = (page: Page): Locator => page.locator('.fc-statement-table tbody td:nth-child(2), .fc-statement-table tbody td:nth-child(6)');

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test.describe(`épico 9, tema ${theme === 'light' ? 'claro' : 'escuro'}, ${width}px`, () => {
      test.use({ colorScheme: theme, viewport: { width, height: VIEWPORT_HEIGHT } });

      test('o bloco de Estado, o estado novo, a Prévia, o Calcular, o painel, os Estados, o ajuste e a cascata não rolam na horizontal e têm contraste', async ({ page, epic9 }) => {
        test.setTimeout(240_000);
        // The copy first: copying signs the Admin in.
        const name = `Campanha orçamento visual e2e ${theme} ${width}`;
        const stateName = `Orçamento visual ${theme} ${width}`;
        await copyWithNewState(page, epic9, BUDGET_WORKFLOW, name, stateName, { initialValue: { kind: 'fixed', value: '2500.00' } });
        await openWorkflow(page, name);
        await openEditor(page, name);

        // The properties of the block.
        await stateLayer(page, BUDGET_BLOCK).click();
        await expect(stateProperties(page)).toContainText('Decimal, 2 casas · Global');
        // The formula editors (Monaco) load after the panel: the capture waits for the three, with their text.
        for (const field of [ruleField(page, BUDGET_BLOCK), outputField(page, 'pontos_concedidos'), outputField(page, 'orcamento_restante')]) await expect(field).toBeAttached();
        await expect(stateProperties(page).locator('.view-lines').first()).toContainText('MÍN(pontos');
        await inspect(page, 'epic9-state-properties', theme, width, { mask: clockAreas(page) });

        // The dialog of a new state, by key, with the fixed initial value (nothing is saved).
        await canvasToolbar(page).getByRole('button', { name: 'Estado', exact: true }).click();
        const block = page.getByRole('dialog', { name: 'Novo bloco de Estado' });
        await block.getByRole('combobox', { name: 'Estado', exact: true }).click();
        await page.getByRole('option', { name: 'Novo estado…', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Novo estado' });
        await dialog.getByRole('textbox', { name: 'Nome', exact: true }).fill('Teto por loja');
        await dialog.getByRole('radiogroup', { name: 'Chave', exact: true }).getByRole('radio', { name: 'Por chave', exact: true }).click();
        await dialog.getByRole('textbox', { name: 'Nome da parte (parte 1)', exact: true }).fill('loja_id');
        await dialog.getByRole('combobox', { name: /Tipo da parte \(parte 1\)/ }).click();
        await page.getByRole('option', { name: 'Inteiro', exact: true }).click();
        await dialog.getByRole('textbox', { name: 'Valor', exact: true }).fill('200,00');
        await inspect(page, 'epic9-new-state-dialog', theme, width, { mask: clockAreas(page) });
        await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
        await block.getByRole('button', { name: 'Cancelar', exact: true }).click();
        await expect(block).toHaveCount(0);

        // The "Prévia" of February, scrolled to the line of the state.
        await openBottomTab(page, 'Prévia');
        await fixPeriod(previewPanel(page), 'periodo', DATA_MONTH);
        expect((await runPreview(page)).status(), 'rodar a prévia').toBe(200);
        const line = previewStateLine(page, stateName);
        await line.scrollIntoViewIfNeeded();
        await expect(line).toContainText('começa em 2.500,00 · termina em 585,60 · 48 registros aplicados');
        await inspect(page, 'epic9-preview', theme, width, { mask: clockAreas(page) });

        // "Calcular" of (1, 1), scrolled to the node of the state.
        await openBottomTab(page, 'Calcular');
        const form = await calculateRecord(page, { nota_id: '1', item_seq: '1' });
        const node = traceBlock(form, BUDGET_BLOCK);
        await node.scrollIntoViewIfNeeded();
        await expect(node).toContainText('Antes 2.500,00 · depois 2.476,66');
        await inspect(page, 'epic9-calculate', theme, width, { mask: clockAreas(page) });

        // Two runs in parallel: the second waits for the lock of the first.
        const first = (await triggerBatch(page, name)).execution;
        const second = await triggerBatch(page, name);
        epic9.advance(first.id, 'applying_state');
        epic9.advance(second.execution.id, 'awaiting_state');
        await expectStatus(epic9, second.panel, 'Aguardando estado');
        await expect(waitNote(page)).toBeVisible();
        await inspect(page, 'epic9-panel-waiting', theme, width, { mask: [...clockAreas(page), waitNote(page)] });

        // The first one at the end, with the section Estado.
        epic9.worker?.finish(first.id);
        epic9.worker?.finish(second.execution.id);
        await page.goto(`/executions/${first.id}`);
        await expectStatus(epic9, executionPanel(page, name), 'Com erros');
        const section = stateSection(page);
        await section.scrollIntoViewIfNeeded();
        await expect(section).toContainText('2.500,00 → 585,60 · 48 registros · versão 49');
        await inspect(page, 'epic9-panel-state', theme, width, { mask: clockAreas(page) });

        // The list of Estados.
        await openStates(page);
        await expect(stateRow(page, stateName)).toContainText('versão 97');
        await expect(statesTable(page).getByRole('row')).toHaveCount(4);
        await inspect(page, 'epic9-state-list', theme, width, { mask: clockAreas(page) });

        // The screen of the state, with the statement.
        await stateRow(page, stateName).getByRole('button', { name: stateName, exact: true }).click();
        await expect(currentValueBox(page)).toContainText('versão 97');
        await inspect(page, 'epic9-state-detail', theme, width, { mask: [...clockAreas(page), statementVaryingCells(page)] });

        // The modal "Ajustar valor", filled in (nothing is sent).
        await currentValueBox(page).getByRole('button', { name: 'Ajustar valor', exact: true }).click();
        await adjustDialog(page).getByRole('textbox', { name: 'Novo valor', exact: true }).fill('500,00');
        await adjustDialog(page).getByRole('textbox', { name: 'Motivo', exact: true }).fill('Aporte extra aprovado pela diretoria');
        await inspect(page, 'epic9-adjust', theme, width, { mask: [...clockAreas(page), statementVaryingCells(page)] });
        await adjustDialog(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
        await expect(adjustDialog(page)).toHaveCount(0);

        // The screen of a cascade simulation, from the second run with 3.000,00: it would end at 1.085,60.
        await simulateCascade(page, /585,60 → 0,00$/, '3.000,00');
        await expect(cascadeDialog(page)).toHaveCount(0);
        await expectCascadeDone(page, epic9);
        await expect(cascadeResult(page)).toContainText('diferença +1.085,60');
        // The title of the step ("Execução 3f2a1c · fev/2026") is painted over; a fixed width keeps the paint the same size.
        await page.addStyleTag({ content: '.fc-cascade-step-text > :nth-child(2) { min-width: 20rem; }' });
        await inspect(page, 'epic9-cascade', theme, width, { mask: clockAreas(page) });
      });
    });
  }
}
