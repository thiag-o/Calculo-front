// Actions and locators of the epic 8 screens (the Fonte Múltiplo block in the properties and in the layers, its items in
// "Calcular" and in the trace drawer), by what the user sees. The ones of the editor, of the panel and of the Testes screen
// are in e2e/epic-4 to e2e/epic-7.
import type { Locator, Page } from '@playwright/test';
import { layers, properties } from '../../epic-4/support/screens';
import { calculate, escape, typeRecordKey, unitRunForm } from '../../epic-5/support/screens';
import { setPeriodDates } from '../../epic-6/support/screens';
import { copyAsAdmin } from '../../epic-7/support/screens';
import type { Schemas } from '../../support/contract';
import { DATA_MONTH, HISTORY_WORKFLOW } from './campaign';
import { expect, type Epic8 } from './fixtures';

type Definition = Schemas['WorkflowDefinition'];

/** The kinds of block as the layers name them beside the block name. */
export type LayerKind = 'Fonte' | 'Fonte Múltiplo' | 'Cálculo' | 'Tabela de Decisão' | 'Grupo';

/** A block in the layers: "Pontuações anteriores , Fonte Múltiplo". */
export const blockLayer = (page: Page, name: string, kind: LayerKind) => layers(page).getByRole('treeitem', { name: new RegExp(`^${escape(name)} , ${escape(kind)}$`) });

/** The properties of the selected Fonte block. */
export const sourceProperties = (page: Page) => properties(page).getByRole('region', { name: 'Fonte', exact: true });

/** The table of the items of a Múltiplo block for one record ("Itens de Pontuações anteriores"). */
export const itemsTable = (scope: Locator, block: string) => scope.getByRole('table', { name: `Itens de ${block}`, exact: true });

/** The data rows of the items table (the header row apart). */
export const itemRows = (scope: Locator, block: string) => itemsTable(scope, block).getByRole('rowgroup').last().getByRole('row');

/**
 * A copy of the "Campanha de referência — histórico" changed by `change`, made by the Admin through the API (`copyWorkflow`):
 * the flows that change the limit, "Sem itens" or the trace level work on it, so the shared workflow and the overlap of its
 * scope (E7-6) stay as they are. Returns the API origin.
 */
export async function copyHistory(page: Page, epic8: Epic8, name: string, change?: (definition: Definition) => Definition): Promise<string> {
  return copyAsAdmin(page, epic8, HISTORY_WORKFLOW, name, change);
}

/** "Calcular" of a record with the period of February 2026; returns the form. */
export async function calculateRecord(page: Page, key: { nota_id: string; item_seq: string }): Promise<Locator> {
  const form = unitRunForm(page);
  await typeRecordKey(form, key);
  // The period starts at its default ("Mês anterior"), or fixed when the preview already fixed it (they share the values).
  const fix = form.getByRole('group', { name: 'periodo', exact: true }).getByRole('button', { name: 'Trocar por um valor fixo', exact: true });
  if (await fix.isVisible()) await fix.click();
  await setPeriodDates(form, 'periodo', DATA_MONTH);
  const response = await calculate(page, form);
  expect(response.status(), `calcular (${key.nota_id}, ${key.item_seq})`).toBe(200);
  return form;
}
