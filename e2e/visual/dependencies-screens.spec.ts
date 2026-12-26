// Visual proof of the screens of a workflow that uses the result of another (project `visual`, simulated mode; F257): the
// "Origens" of Executar lote with one reused and one calculated, the Dependências section of the panel of the execution, and,
// in "Calcular" and "Prévia", the missing result of the origin (409) and the blocked record, in each theme at 1440 px. The
// API is the one of the epic 13 (dependencies-simulation.ts); what a screen needs beyond it is answered here.
// Pixel comparison (F134, D45 option C): compared with its baseline; nothing here varies between runs.
import type { Page } from '@playwright/test';
import { calculate, openBottomTab, previewPanel, typeRecordKey, unitRunForm } from '../epic-5/support/screens';
import { EXAMPLES, type Schemas } from '../support/contract';
import { test as dependenciesTest } from '../support/dependencies-fixtures';
import { CLOSING_ID, CLOSING_RUN_ID } from '../support/dependencies-simulation';
import { signIn } from '../support/screens';
import { FIXED_CLOCK_FIXTURES, THEMES, VIEWPORT_HEIGHT, expect, inspect } from './support';

const WIDTH = 1440;
const test = dependenciesTest.extend(FIXED_CLOCK_FIXTURES);

/** Answers one route with a fixed body; installed after the simulation, so it answers first and hands the rest on. */
async function answer(page: Page, path: RegExp, status: number, body: unknown, method = 'POST'): Promise<void> {
  await page.route(
    (url) => path.test(url.pathname),
    async (route) => {
      if (route.request().method() !== method) return route.fallback();
      const origin = route.request().headers()['origin'] ?? '*';
      await route.fulfill({
        status,
        contentType: status < 400 ? 'application/json' : 'application/problem+json',
        body: JSON.stringify(body),
        headers: { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true' },
      });
    },
  );
}

const PREVIEWS = /\/draft\/previews$/;
const UNIT_RUNS = /\/draft\/unit-runs$/;

/** One record that goes well and one that reaches an item of the origin with an error. */
const BLOCKED_PREVIEW = {
  ...EXAMPLES.Preview,
  counted_records: 2,
  total_known: false,
  sources: [],
  state_blocks: [],
  groups: [
    {
      node_id: null,
      records: [
        { record_key: { nota_id: '1' }, status: 'ok', inputs: { nota_id: '1' }, outputs: {} },
        { record_key: { nota_id: '5' }, status: 'blocked', inputs: { nota_id: '5' }, outputs: {} },
      ],
    },
  ],
};

/** The plan with both kinds of origin: one reused and one to calculate. */
const PLAN = {
  items: [
    ...(EXAMPLES.ExecutionPlanReuse as Schemas['ExecutionPlan']).items.map((item) => ({ ...item, alias: 'anterior' })),
    ...(EXAMPLES.ExecutionPlanRunAndDeliver as Schemas['ExecutionPlan']).items,
  ],
};

/** The origin of the closing with an origin of its own, so that the panel shows the tree (more than one level). */
const EXAMPLE_TREE = EXAMPLES.ExecutionTree as Schemas['ExecutionTree'];
const BASE_RUN_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d03';
const TREE: Schemas['ExecutionTree'] = {
  ...EXAMPLE_TREE,
  nodes: [
    EXAMPLE_TREE.nodes[0]!,
    { ...EXAMPLE_TREE.nodes[1]!, depends_on: [BASE_RUN_ID] },
    {
      execution: BASE_RUN_ID,
      workflow: { id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e30', name: 'Campanha de referência — base' },
      version: 2,
      mode: 'dependency',
      status: 'completed',
      how: 'reused',
      depends_on: [],
    },
  ],
};

for (const theme of THEMES) {
  test.describe(`telas com dependências, tema ${theme === 'light' ? 'claro' : 'escuro'}, ${WIDTH}px`, () => {
    test.use({ colorScheme: theme, viewport: { width: WIDTH, height: VIEWPORT_HEIGHT } });

    test.beforeEach(async ({ page, dependencies }) => {
      dependencies.simulation.declareDependency();
      await signIn(page, dependencies.account());
    });

    test('Executar lote mostra uma origem reaproveitada e uma calculada', async ({ page }) => {
      await answer(page, /\/execution-plan$/, 200, PLAN);
      await page.goto(`/workflows/${CLOSING_ID}`);
      await page.getByRole('button', { name: 'Executar lote', exact: true }).first().click();
      const origins = page.getByRole('dialog', { name: 'Executar lote' }).getByRole('status', { name: 'Origens' });
      await expect(origins.getByRole('listitem')).toHaveCount(2);
      await origins.scrollIntoViewIfNeeded();
      await inspect(page, 'epic13-plan-origins', theme, WIDTH);
    });

    test('o painel da execução mostra a seção Dependências', async ({ page, dependencies }) => {
      // Finished: nothing is read again, so the screen does not move.
      dependencies.simulation.finishOrigin();
      await answer(page, /\/tree$/, 200, TREE, 'GET');
      await page.goto(`/executions/${CLOSING_RUN_ID}`);
      const section = page.getByRole('region', { name: 'Dependências' });
      await expect(section.getByRole('list', { name: 'Árvore de execuções' })).toContainText('Sem entrega');
      await section.evaluate((element) => element.scrollIntoView({ block: 'start' }));
      await inspect(page, 'epic13-execution-dependencies', theme, WIDTH);
    });

    test('Calcular diz que falta o resultado da origem', async ({ page }) => {
      await page.goto(`/workflows/${CLOSING_ID}/editor`);
      await openBottomTab(page, 'Calcular');
      const form = unitRunForm(page);
      await typeRecordKey(form, { nota_id: '5' });
      await calculate(page, form);
      const simulate = page.locator('.fc-missing-result').getByRole('button', { name: 'Simular', exact: true });
      await simulate.scrollIntoViewIfNeeded();
      await inspect(page, 'epic13-unit-run-missing-result', theme, WIDTH);
    });

    test('a Prévia diz que falta o resultado da origem', async ({ page }) => {
      await answer(page, PREVIEWS, 409, EXAMPLES.DependencyResultMissing);
      await page.goto(`/workflows/${CLOSING_ID}/editor`);
      await openBottomTab(page, 'Prévia');
      await previewPanel(page).getByRole('button', { name: 'Rodar prévia', exact: true }).click();
      const simulate = previewPanel(page).getByRole('button', { name: 'Simular', exact: true });
      await simulate.scrollIntoViewIfNeeded();
      await inspect(page, 'epic13-preview-missing-result', theme, WIDTH);
    });

    test('Calcular mostra o registro bloqueado', async ({ page }) => {
      await answer(page, UNIT_RUNS, 200, EXAMPLES.UnitRunBlocked);
      await page.goto(`/workflows/${CLOSING_ID}/editor`);
      await openBottomTab(page, 'Calcular');
      const form = unitRunForm(page);
      await typeRecordKey(form, { nota_id: '5' });
      await calculate(page, form);
      const blocked = page.getByText('Resultado do cálculo: bloqueado');
      await expect(blocked).toBeAttached();
      await page.getByRole('button', { name: 'Salvar como teste' }).scrollIntoViewIfNeeded();
      await inspect(page, 'epic13-unit-run-blocked', theme, WIDTH);
    });

    test('a Prévia mostra o registro bloqueado', async ({ page }) => {
      await answer(page, PREVIEWS, 200, BLOCKED_PREVIEW);
      await page.goto(`/workflows/${CLOSING_ID}/editor`);
      await openBottomTab(page, 'Prévia');
      await previewPanel(page).getByRole('button', { name: 'Rodar prévia', exact: true }).click();
      const word = previewPanel(page).getByText('bloqueado', { exact: true });
      await word.scrollIntoViewIfNeeded();
      await inspect(page, 'epic13-preview-blocked', theme, WIDTH);
    });
  });
}
