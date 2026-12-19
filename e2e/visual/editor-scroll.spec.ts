// The page of the editor does not scroll (D317, F235): with the editor open the document is never taller nor wider than the window,
// and the mouse wheel does not take it to a blank area. The panels that scroll inside (Camadas, Propriedades, the bottom panel) keep
// scrolling up to their last field. The cause was a hidden label (`position: absolute`) with no positioned ancestor: it hung from the
// window, below the scroll box of its panel, and stretched the document (3267px of height at 900px of width).
// The proof is measured in the browser, one panel at a time, at 900, 1180 and 1440px of width and 900px of height, on the properties
// of the workflow (with several parameters), of a block, of a group and of the instance of a component, with the layers and with the
// bottom panel (Calcular, Prévia and Problemas). No photo: the measure says it all.
import type { Locator, Page } from '@playwright/test';
import { callApi } from '../epic-2/support/screens';
import { canvas, layers, properties } from '../epic-4/support/screens';
import { openBottomTab } from '../epic-5/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import { expect, test } from '../epic-12/support/fixtures';
import { componentizeThroughApi, instanceNode, prepareComponentizeCopy } from '../epic-12/support/screens';
import type { Schemas } from '../support/contract';
import { FIXED_CLOCK_FIXTURES } from './support';

const fixedTest = test.extend(FIXED_CLOCK_FIXTURES);

const WIDTHS = [900, 1180, 1440] as const;
const HEIGHT = 900;
/** Tolerance for sub-pixel rounding. */
const EPSILON = 1;

/** What stretches the document: an element that ends past the window and that no scroll box above it holds. */
interface Culprit {
  element: string;
  bottom: number;
  right: number;
}

interface PageMeasure {
  documentHeight: number;
  documentWidth: number;
  culprits: Culprit[];
}

async function measurePage(page: Page): Promise<PageMeasure> {
  return page.evaluate(() => {
    const root = document.documentElement;
    const culprits: { element: string; bottom: number; right: number }[] = [];
    const describe = (element: Element) =>
      `${element.tagName.toLowerCase()}.${[...element.classList].join('.')}${element.textContent ? ` "${element.textContent.trim().slice(0, 30)}"` : ''}`;
    // A box is held when an ancestor that is its containing block (for an absolute box, the nearest positioned one) clips it.
    const held = (element: Element): boolean => {
      const absolute = getComputedStyle(element).position === 'absolute';
      let parent: Element | null = absolute ? (element as HTMLElement).offsetParent : element.parentElement;
      while (parent && parent !== document.body && parent !== root) {
        const style = getComputedStyle(parent);
        if (style.overflowX !== 'visible' || style.overflowY !== 'visible') return true;
        parent = parent.parentElement;
      }
      return false;
    };
    const reach = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return { rect, style: getComputedStyle(element) };
    };
    for (const element of document.body.querySelectorAll('*')) {
      const { rect, style } = reach(element);
      if (rect.width === 0 && rect.height === 0) continue;
      if (rect.bottom <= window.innerHeight + 1 && rect.right <= window.innerWidth + 1) continue;
      const parent = (element as HTMLElement).offsetParent;
      const where = style.position === 'absolute' ? ` abs em ${parent ? describe(parent).slice(0, 40) : 'nada'}` : ` ${style.position}`;
      culprits.push({ element: describe(element) + where + (held(element) ? ' [segurado]' : ''), bottom: Math.round(rect.bottom), right: Math.round(rect.right) });
    }
    culprits.sort((x, y) => Number(x.element.includes('[segurado]')) - Number(y.element.includes('[segurado]')));
    return { documentHeight: root.scrollHeight, documentWidth: root.scrollWidth, culprits: culprits.slice(0, 8) };
  });
}

/** The wheel over the canvas, over the sides and over the bottom does not move the document. */
async function wheelOverEverything(page: Page): Promise<number> {
  const size = page.viewportSize()!;
  for (const [x, y] of [
    [size.width / 2, size.height / 2],
    [size.width - 40, size.height / 2],
    [40, size.height / 2],
    [size.width / 2, size.height - 20],
  ] as const) {
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 4000);
  }
  return page.evaluate(() => {
    const moved = Math.max(window.scrollY, document.documentElement.scrollTop, document.body.scrollTop);
    // Whatever the wheel did, the next measure starts from the top.
    window.scrollTo(0, 0);
    return moved;
  });
}

/**
 * The scroll box reaches its last field: after scrolling to the end, the lowest thing in the flow of the box ends inside it
 * (null = it does). A box that does not hold its content, or content that hangs below the box, fails.
 */
async function reachesLastField(scroller: Locator): Promise<string | null> {
  return scroller.evaluate((box) => {
    box.scrollTop = box.scrollHeight;
    const frame = box.getBoundingClientRect();
    let lowest = frame.top;
    for (const element of box.querySelectorAll('*')) {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      if (rect.width <= 1 || rect.height <= 1 || style.visibility === 'hidden' || style.position === 'absolute' || style.position === 'fixed') continue;
      lowest = Math.max(lowest, rect.bottom);
    }
    return lowest <= frame.bottom + 1 && lowest >= frame.top ? null : `o conteúdo termina em ${Math.round(lowest)}, a caixa em ${Math.round(frame.bottom)}`;
  });
}

interface Scenario {
  name: string;
  /** Opens what the scenario measures, and returns the scroll boxes whose last field must be reachable. */
  open: (page: Page) => Promise<Locator[]>;
}

const bottomPanel = (page: Page) => page.locator('.fc-editor-bottom-panel');

/** The workflow with six parameters of every kind (more than the panel holds at 900px). */
async function declareParameters(page: Page, apiOrigin: string, workflowId: string): Promise<void> {
  const read = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${workflowId}/draft`);
  expect(read.status, 'ler o rascunho').toBe(200);
  const draft = read.body as Schemas['Draft'];
  const parameter = (name: string, type: Schemas['ParameterType'], extra: Partial<Schemas['WorkflowParameter']> = {}): Schemas['WorkflowParameter'] => ({
    name,
    type,
    required: false,
    list: false,
    scale: type === 'decimal' ? 2 : null,
    default: null,
    allowed_values: null,
    description: `Parâmetro ${name} do teste de rolagem`,
    ...extra,
  });
  const saved = await callApi(page, apiOrigin, 'PUT', `/v1/workflows/${workflowId}/draft`, {
    revision: draft.revision,
    definition: {
      ...draft.definition,
      parameters: [
        parameter('periodo', 'period', { required: true, default: { kind: 'relative', value: 'previous_month' } }),
        parameter('cliente', 'text'),
        parameter('quantidade_minima', 'integer'),
        parameter('taxa', 'decimal'),
        parameter('inicio', 'date'),
        parameter('ativo', 'boolean'),
      ],
    },
  } satisfies Schemas['DraftUpdate']);
  expect(saved.status, `gravar os parâmetros (${String(saved.code)})`).toBe(200);
}

const SCENARIOS: Scenario[] = [
  {
    name: 'propriedades do workflow, com vários parâmetros',
    open: async (page) => {
      await expect(properties(page).getByRole('group', { name: 'Parâmetro cliente', exact: true })).toBeVisible();
      return [page.locator('.fc-editor-properties')];
    },
  },
  {
    name: 'propriedades de um bloco',
    open: async (page) => {
      await layers(page).getByRole('treeitem', { name: /Pontos base/ }).first().click();
      await expect(properties(page).getByRole('textbox', { name: /^Fórmula de Pontos base/ })).toBeVisible();
      return [page.locator('.fc-editor-properties')];
    },
  },
  {
    name: 'propriedades de um grupo',
    open: async (page) => {
      await canvas(page).getByRole('group', { name: /^Pontuação, Grupo/ }).click();
      await expect(properties(page).getByRole('region', { name: 'Grupo', exact: true })).toBeVisible();
      return [page.locator('.fc-editor-properties')];
    },
  },
  {
    name: 'o painel Calcular',
    open: async (page) => {
      await openBottomTab(page, 'Calcular');
      await expect(page.getByRole('form', { name: 'Calcular', exact: true })).toBeVisible();
      return [bottomPanel(page), page.locator('.fc-editor-properties')];
    },
  },
  {
    name: 'o painel Prévia',
    open: async (page) => {
      await openBottomTab(page, 'Prévia');
      return [bottomPanel(page), page.locator('.fc-editor-properties')];
    },
  },
  {
    name: 'o painel Problemas',
    open: async (page) => {
      await openBottomTab(page, 'Problemas');
      return [bottomPanel(page), page.locator('.fc-editor-properties')];
    },
  },
];

async function expectPageStill(page: Page, label: string): Promise<void> {
  const size = page.viewportSize()!;
  // The layout settles on a signal: the boxes are read until two readings in a row are the same.
  let measure = await measurePage(page);
  let previous = '';
  await expect
    .poll(
      async () => {
        measure = await measurePage(page);
        const reading = `${measure.documentHeight}x${measure.documentWidth}`;
        const settled = reading === previous;
        previous = reading;
        return settled;
      },
      { message: `${label}: o documento assentou` },
    )
    .toBe(true);
  const stretchedBy = JSON.stringify(measure.culprits);
  expect.soft(measure.documentHeight, `${label}: altura do documento (janela ${size.height}); estica: ${stretchedBy}`).toBeLessThanOrEqual(size.height + EPSILON);
  expect.soft(measure.documentWidth, `${label}: largura do documento (janela ${size.width}); estica: ${stretchedBy}`).toBeLessThanOrEqual(size.width + EPSILON);
  expect.soft(await wheelOverEverything(page), `${label}: a roda do mouse não leva o documento a lugar nenhum`).toBe(0);
}

fixedTest.describe('a página do editor não rola', () => {
  fixedTest.use({ viewport: { width: 900, height: HEIGHT } });

  fixedTest(
    'com as propriedades do workflow, de um bloco, de um grupo e da instância, as Camadas e o painel de baixo, a 900, 1180 e 1440 px, o documento fica na janela e os painéis rolam por dentro',
    async ({ page, epic12 }) => {
      fixedTest.setTimeout(420_000);
      const copy = await prepareComponentizeCopy(page, epic12, 'Campanha rolagem visual e2e 900');
      await declareParameters(page, copy.apiOrigin, copy.id);
      await signInAfterApi(page, epic12, copy.apiOrigin, 'admin');
      await page.goto(`/workflows/${copy.id}/editor`);
      await expect(layers(page).getByRole('treeitem').first()).toBeVisible();
      await expect(page.getByText(/Salvando/)).toHaveCount(0);

      const check = async (name: string, boxes: Locator[]) => {
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: HEIGHT });
          const label = `${name} · ${width}px`;
          await expectPageStill(page, label);
          for (const box of [...boxes, page.locator('.fc-editor-layers')]) {
            expect.soft(await reachesLastField(box), `${label}: o painel rola por dentro até o último campo`).toBeNull();
          }
        }
      };

      for (const scenario of SCENARIOS) {
        await check(scenario.name, await scenario.open(page));
      }

      // The instance of a component: the group componentized through the API, the page reloaded.
      await componentizeThroughApi(page, copy, 'Pontuação rolagem');
      await page.reload();
      await instanceNode(page).click();
      await expect(properties(page).getByRole('combobox', { name: 'Versão', exact: true })).toBeVisible();
      await check('propriedades da instância do componente', [page.locator('.fc-editor-properties')]);
    },
  );
});
