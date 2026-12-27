// Actions and locators of the epic 13 flows (the section Dependências, the wait of a batch and the panel of an execution), by
// what the user sees. The ones of the editor and of the trigger are in e2e/epic-4 to e2e/epic-10.
import type { Locator, Page } from '@playwright/test';
import { callApi } from '../../epic-2/support/screens';
import { properties } from '../../epic-4/support/screens';
import { csvRows, downloadCsv } from '../../epic-6/support/screens';
import type { Schemas } from '../../support/contract';
import { expect, type Epic13, type Pair } from './fixtures';

/** A real batch waits for the worker: the origin and then the closing. */
export const REAL_WAIT = 180_000;

export const dependencyGroup = (page: Page) => properties(page).getByRole('group', { name: /^Dependência campanha/ });

/** The field "Valor" of the parameter `periodo` of the dependency. */
export const periodValue = (page: Page) => dependencyGroup(page).getByRole('combobox', { name: /^Valor/ });

export async function addDependency(page: Page, originName: string): Promise<void> {
  await properties(page).getByRole('button', { name: 'Adicionar dependência', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Adicionar dependência' });
  await dialog.getByRole('searchbox', { name: 'Buscar workflow' }).fill(originName);
  await dialog.getByRole('button', { name: new RegExp(`^${originName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).click();
}

export const dependenciesSection = (page: Page) => page.getByRole('region', { name: 'Dependências', exact: true });
export const totals = (page: Page) => page.getByRole('region', { name: 'Totais', exact: true });
export const total = (page: Page, label: string) => totals(page).getByText(label, { exact: true }).locator('..');
export const panelStatus = (page: Page) => page.locator('.fc-execution-subtitle');

export const origins = (dialog: Locator) => dialog.getByRole('status', { name: 'Origens' });

/** The mode of the run of the origin that served the newest execution of the origin: `dependency` delivers nothing. */
export async function newestOriginMode(page: Page, epic13: Epic13, apiOrigin: string, originId: string): Promise<string> {
  const [newest] = await epic13.executionsOf(page, originId);
  if (epic13.simulation) return epic13.simulation.runsOf(originId)[0]!.mode;
  return ((await callApi(page, apiOrigin, 'GET', `/v1/executions/${newest!}`)).body as Schemas['Execution']).mode;
}

/**
 * The CSV the panel on screen delivers, by its column names (the technical columns come first, E6-10): the key of each line
 * (the values of `keys`, joined by "/") and the line.
 */
export async function deliveredLines(page: Page, keys: readonly string[] = ['nota_id']): Promise<Map<string, Record<string, string>>> {
  const [header = [], ...rows] = csvRows((await downloadCsv(page, page.locator('body'))).text);
  return new Map(
    rows.map((row) => {
      const line = Object.fromEntries(header.map((name, index) => [name, row[index] ?? '']));
      return [keys.map((key) => line[key]).join('/'), line];
    }),
  );
}

/** Points and items of each note delivered: what is compared between two batches and with the reference file. */
export const noteValues = (lines: ReadonlyMap<string, Record<string, string>>) =>
  Object.fromEntries([...lines].map(([note, line]) => [note, [line.pontos_nota, line.itens_pontuados]]));

/** The execution of the address, `/executions/{id}`. */
export function executionOfAddress(page: Page): string {
  return new URL(page.url()).pathname.split('/').pop()!;
}

/** Waits for the execution to reach one of the states, by the API (real mode: the wait is not read from the screen). */
export async function waitForStatus(page: Page, apiOrigin: string, id: string, statuses: readonly Schemas['ExecutionStatus'][]): Promise<void> {
  await expect
    .poll(async () => (await callApi(page, apiOrigin, 'GET', `/v1/executions/${id}`)).body as Schemas['Execution'], { timeout: REAL_WAIT, intervals: [1_000, 2_000, 5_000] })
    .toMatchObject({ status: expect.stringMatching(new RegExp(`^(${statuses.join('|')})$`)) });
}

/**
 * The runs of the panel on screen end: simulated, the test moves the worker (`finishOrigin`); real, the worker runs alone
 * and the state is read from the API. Then the panel reads it at its next refresh.
 */
export async function finishRuns(page: Page, epic13: Epic13, apiOrigin: string): Promise<void> {
  if (epic13.simulation) {
    epic13.simulation.finishOrigin();
    return;
  }
  await waitForStatus(page, apiOrigin, executionOfAddress(page), ['completed', 'completed_with_errors']);
  await page.reload();
}

/** The dialog "Executar lote" from the Overview of the closing, with the period of February 2026. */
export async function openClosingTrigger(page: Page, pair: Pair): Promise<Locator> {
  await page.goto(`/workflows/${pair.closingId}`);
  await page.getByRole('button', { name: 'Executar lote', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Executar lote' });
  const period = dialog.getByRole('group', { name: 'periodo', exact: true });
  await expect(period).toBeVisible();
  const replace = period.getByRole('button', { name: 'Trocar por um valor fixo', exact: true });
  if (await replace.isVisible()) await replace.click();
  await period.getByLabel('Início', { exact: true }).fill('2026-02-01');
  await period.getByLabel('Fim', { exact: true }).fill('2026-02-28');
  return dialog;
}
