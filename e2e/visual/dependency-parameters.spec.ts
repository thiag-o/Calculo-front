// Visual proof of the parameters of a dependency (project `visual`, simulated mode; F258, D376): the Dependências section of the
// workflow panel right after adding the origin, with the parameters of its version (a period, a decimal, a list and two optional
// ones, with and without a default in the origin), in each theme at 1440 px, with the same checks as screens.spec.ts. The three
// reads of the origin are answered here; the rest is the simulation of epic 4.
// Pixel comparison (F134, D45 option C): compared with its baseline; nothing here varies between runs.
import type { Page } from '@playwright/test';
import { mainNavigation } from '../epic-2/support/screens';
import { SAMPLE_WORKFLOW } from '../epic-4/support/simulation';
import { EXAMPLES } from '../support/contract';
import { signIn } from '../support/screens';
import { THEMES, VIEWPORT_HEIGHT, expect, inspect, test } from './support';

const WIDTH = 1440;
const ORIGIN_ID = '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const ORIGIN_NAME = 'Campanha de referência — origem';
const AUTHOR = { id: '5f0c2a8e-4b1d-4c3e-9a77-1d2e3f4a5b6c', name: 'Ana Souza' };
const PUBLISHED = { number: 1, message: 'Primeira versão', published_at: '2026-12-09T12:00:00Z', published_by: AUTHOR };

const parameter = (name: string, type: string, changes: object = {}) => ({
  name,
  type,
  required: true,
  list: false,
  scale: null,
  has_default: false,
  ...changes,
});

const ORIGIN = {
  id: ORIGIN_ID,
  name: ORIGIN_NAME,
  objective: null,
  kind: 'batch',
  updated_at: '2026-12-09T12:00:00Z',
  updated_by: AUTHOR,
  draft: { revision: 1, updated_at: '2026-12-09T12:00:00Z', updated_by: AUTHOR, node_count: 1, problem_count: 0 },
  published_version: PUBLISHED,
  open_version: null,
};

const RESULT = {
  workflow_id: ORIGIN_ID,
  workflow_name: ORIGIN_NAME,
  version: 1,
  parameters: [
    parameter('periodo', 'period'),
    parameter('taxa', 'decimal', { scale: 2 }),
    parameter('lojas', 'text', { list: true }),
    parameter('meta', 'integer', { required: false, has_default: true }),
    parameter('bonus', 'decimal', { required: false, scale: 2 }),
  ],
  columns: [{ variable_id: '10000000-0000-5000-8000-000000000001', name: 'pontos', origin: 'output', type: 'decimal', scale: 2 }],
};

/** The one version of the origin, from the contract example of a published version (every field of `WorkflowVersion`). */
const VERSION = {
  ...EXAMPLES.WorkflowVersionPublished,
  ...PUBLISHED,
  workflow_id: ORIGIN_ID,
  workflow: { id: ORIGIN_ID, name: ORIGIN_NAME },
  base_version: null,
};

/** Answers the reads of the origin; installed after the simulations, so it answers first and hands the rest on. */
async function serveOrigin(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname.endsWith('/v1/workflows') || url.pathname.includes(`/v1/workflows/${ORIGIN_ID}/`),
    async (route) => {
      const url = new URL(route.request().url());
      const origins = url.pathname.endsWith('/v1/workflows') && url.searchParams.get('kind') === 'batch';
      const body = origins
        ? { items: [ORIGIN], next_cursor: null }
        : url.pathname.endsWith('/result-interface')
          ? RESULT
          : url.pathname.endsWith(`/${ORIGIN_ID}/versions`)
            ? { items: [VERSION], next_cursor: null }
            : null;
      if (body === null || route.request().method() !== 'GET') return route.fallback();
      const origin = route.request().headers()['origin'] ?? '*';
      await route.fulfill({ json: body, headers: { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true' } });
    },
  );
}

for (const theme of THEMES) {
  test.describe(`parâmetros da dependência, tema ${theme === 'light' ? 'claro' : 'escuro'}, ${WIDTH}px`, () => {
    test.use({ colorScheme: theme, viewport: { width: WIDTH, height: VIEWPORT_HEIGHT } });

    test('a seção Parâmetros não rola na horizontal e tem contraste', async ({ page, api }) => {
      await page.goto('/sign-in');
      await signIn(page, api.account('admin'));
      await serveOrigin(page);
      await mainNavigation(page).getByRole('link', { name: 'Workflows', exact: true }).click();
      await page.getByRole('list', { name: 'Workflows' }).getByRole('button', { name: SAMPLE_WORKFLOW, exact: true }).click();
      await page.locator('header').getByRole('button', { name: 'Abrir editor', exact: true }).click();

      const dependencies = page.getByRole('group', { name: 'Dependências', exact: true });
      await dependencies.getByRole('button', { name: 'Adicionar dependência' }).click();
      await page.getByRole('dialog').getByRole('button', { name: new RegExp(ORIGIN_NAME) }).click();
      const rows = dependencies.getByRole('list', { name: /^Parâmetros de / });
      await expect(rows.getByRole('group', { name: 'Parâmetro bonus' })).toContainText(`Sem padrão em ${ORIGIN_NAME}: fica vazio.`);
      await expect(page.getByText('Salvo há instantes')).toBeVisible();
      // From the heading "Parâmetros", so that every row is in the capture.
      await rows.evaluate((list) => list.parentElement?.scrollIntoView({ block: 'start' }));
      await inspect(page, 'epic13-dependency-parameters', theme, WIDTH);
    });
  });
}
