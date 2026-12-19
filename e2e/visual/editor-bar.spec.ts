// The bar on top of the editor when its items do not fit on one line (D307, D313, F234; estilos.md §15): the name and the state go on
// the first line, the actions on the second, at the right edge, and no button is cut. The proof is the measured boxes
// (getBoundingClientRect) of each button against the window and the bar, and the photo; the canvas and the panels below the bar are
// measured too, because a bar that grows must not push them out of the window nor cut them.
// - 900px: the workflow with "baseado na v2" and the state of the save in the bar (the case F221 saw "Enviar para revisão" cut);
// - 1180px: the workflow with "1 problema" in the bar (the same cut, F221);
// - 1440px: the same bar as in 900px, which fits on one line: nothing changes (48px, one line, no photo here: the other screens at
//   1440px already have the bar in their captures).
import type { Page } from '@playwright/test';
import { signInAfterApi } from '../epic-10/support/screens';
import { test as epic12Test, expect } from '../epic-12/support/fixtures';
import {
  componentizeThroughApi,
  prepareComponentizeCopy,
  preparePublishedPair,
  publishFunctionV2,
} from '../epic-12/support/screens';
import { clockAreas } from './clock-areas';
import { FIXED_CLOCK_FIXTURES, THEMES, VIEWPORT_HEIGHT, inspect } from './support';

const test = epic12Test.extend(FIXED_CLOCK_FIXTURES);

/** A box in the coordinates of the window. */
interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface BarMeasures {
  window: { width: number; height: number };
  bar: Box;
  start: Box;
  actions: Box;
  /** Every button and note of the bar, by name, with its box. */
  items: { name: string; box: Box }[];
  /** What the bar says it overflows: scrollWidth over clientWidth of the bar and of its two groups. */
  clippedBy: number;
  canvas: Box;
  layers: Box;
  properties: Box;
  bottomPanel: Box;
  /** How far the page scrolls past the window (0 and 0: it does not). */
  pageScroll: { horizontal: number; vertical: number };
}

/** The boxes of the bar, of its items and of what is below it, read in the page. */
async function measure(page: Page): Promise<BarMeasures> {
  return page.evaluate(() => {
    const box = (element: Element | null): Box => {
      const rect = (element ?? document.body).getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
    };
    const bar = document.querySelector('.fc-editor-bar')!;
    const start = bar.querySelector('.fc-editor-bar-start') ?? bar;
    const actions = bar.querySelector('.fc-editor-bar-actions') ?? bar;
    const items = [...bar.querySelectorAll('button, [role="status"]:not(.fc-visually-hidden), .fc-editor-function-note, .fc-editor-based-on, .fc-editor-save')]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      })
      .map((element) => ({
        name: element.getAttribute('aria-label') ?? (element.textContent ?? '').trim(),
        box: box(element),
      }));
    const root = document.documentElement;
    const over = (element: Element) => element.scrollWidth - element.clientWidth;
    return {
      window: { width: window.innerWidth, height: window.innerHeight },
      bar: box(bar),
      start: box(start),
      actions: box(actions),
      items,
      clippedBy: Math.max(over(bar), over(start), over(actions)),
      canvas: box(document.querySelector('.fc-editor-canvas')),
      layers: box(document.querySelector('.fc-editor-layers')),
      properties: box(document.querySelector('.fc-editor-properties')),
      bottomPanel: box(document.querySelector('.fc-editor-bottom')),
      pageScroll: { horizontal: root.scrollWidth - window.innerWidth, vertical: root.scrollHeight - window.innerHeight },
    };
  });
}

/** The padding of the bar at the sides (estilos §9: 12px), in px. */
const BAR_SIDE_PADDING = 12;
/** The bar of one line (estilos §9). */
const ONE_LINE_HEIGHT = 48;
/** Tolerance for sub-pixel rounding. */
const EPSILON = 1;

/** Every item of the bar is whole inside the window and inside the bar, nothing is cut. */
function expectNothingCut(measures: BarMeasures, label: string): void {
  const { window: size, bar } = measures;
  expect(measures.clippedBy, `${label}: a barra não corta nada (scroll maior que a caixa)`).toBeLessThanOrEqual(0);
  for (const { name, box } of measures.items) {
    expect(box.left, `${label}: "${name}" não passa da borda esquerda da janela`).toBeGreaterThanOrEqual(-EPSILON);
    expect(box.right, `${label}: "${name}" não passa da borda direita da janela (${size.width}px)`).toBeLessThanOrEqual(size.width + EPSILON);
    expect(box.top, `${label}: "${name}" fica dentro da barra, por cima`).toBeGreaterThanOrEqual(bar.top - EPSILON);
    expect(box.bottom, `${label}: "${name}" fica dentro da barra, por baixo`).toBeLessThanOrEqual(bar.bottom + EPSILON);
  }
}

/** The canvas and the panels are whole below the bar, inside the window: no fixed height cuts them, the page does not scroll. */
function expectPanelsWhole(measures: BarMeasures, label: string): void {
  const { window: size, bar, canvas, layers, properties, bottomPanel } = measures;
  for (const [name, box] of [['o canvas', canvas], ['as Camadas', layers], ['as Propriedades', properties]] as const) {
    expect(box.top, `${label}: ${name} começa abaixo da barra`).toBeGreaterThanOrEqual(bar.bottom - EPSILON);
    expect(box.bottom - box.top, `${label}: ${name} mantém altura para trabalhar`).toBeGreaterThanOrEqual(150);
    expect(box.bottom, `${label}: ${name} termina antes do painel de baixo`).toBeLessThanOrEqual(bottomPanel.top + EPSILON);
  }
  expect(bottomPanel.bottom, `${label}: o painel de baixo termina dentro da janela`).toBeLessThanOrEqual(size.height + EPSILON);
  expect(bottomPanel.bottom, `${label}: o painel de baixo vai até o fim da janela`).toBeGreaterThanOrEqual(size.height - EPSILON);
  expect(measures.pageScroll.horizontal, `${label}: a página não rola na horizontal`).toBeLessThanOrEqual(0);
}

/** The bar is on two lines: the actions are below the name and the state, and they end at the right edge of the bar. */
function expectTwoLines(measures: BarMeasures, label: string): void {
  const { bar, start, actions } = measures;
  expect(actions.top, `${label}: as ações ficam abaixo do nome e do estado`).toBeGreaterThanOrEqual(start.bottom - EPSILON);
  expect(bar.bottom - bar.top, `${label}: a barra tem duas linhas de altura`).toBeGreaterThan(ONE_LINE_HEIGHT + 16);
  const last = measures.items.filter((item) => item.box.top >= start.bottom - EPSILON).sort((a, b) => b.box.right - a.box.right)[0]!;
  expect(last.box.right, `${label}: as ações terminam no canto direito da barra ("${last.name}")`).toBeGreaterThanOrEqual(bar.right - BAR_SIDE_PADDING - EPSILON);
  expect(last.box.right, `${label}: as ações não passam do canto direito da barra`).toBeLessThanOrEqual(bar.right - BAR_SIDE_PADDING + EPSILON);
}

/** The bar is on one line, as it always was: 48px, the actions beside the name and the state. */
function expectOneLine(measures: BarMeasures, label: string): void {
  const { bar, start, actions } = measures;
  expect(bar.bottom - bar.top, `${label}: a barra tem 48px`).toBeCloseTo(ONE_LINE_HEIGHT, 0);
  expect(actions.top, `${label}: as ações ficam na mesma linha do nome e do estado`).toBeLessThan(start.bottom - EPSILON);
}

const TWO_LINE_CASES = [
  { width: 900, scenario: 'v2' },
  { width: 1180, scenario: 'problem' },
] as const;

for (const theme of THEMES) {
  for (const { width, scenario } of TWO_LINE_CASES) {
    test.describe(`barra do editor, tema ${theme === 'light' ? 'claro' : 'escuro'}, ${width}px`, () => {
      test.use({ colorScheme: theme, viewport: { width, height: VIEWPORT_HEIGHT } });

      test(
        scenario === 'v2'
          ? 'com "baseado na v2" e o estado do salvamento, as ações descem para a segunda linha, à direita, e nenhum botão fica cortado'
          : 'com "1 problema", as ações descem para a segunda linha, à direita, e nenhum botão fica cortado',
        async ({ page, epic12 }) => {
          test.setTimeout(300_000);
          let workflowId: string;
          let apiOrigin: string;
          if (scenario === 'v2') {
            const { copy, made } = await preparePublishedPair(page, epic12, `Campanha barra v2 visual e2e ${theme} ${width}`);
            await publishFunctionV2(page, epic12, copy.apiOrigin, made.functionId);
            workflowId = copy.id;
            apiOrigin = copy.apiOrigin;
          } else {
            // The instance of the component without a version is the problem of the bar ("1 problema").
            const copy = await prepareComponentizeCopy(page, epic12, `Campanha barra problema visual e2e ${theme} ${width}`);
            await componentizeThroughApi(page, copy, 'Pontuação barra');
            workflowId = copy.id;
            apiOrigin = copy.apiOrigin;
          }
          await signInAfterApi(page, epic12, apiOrigin, 'admin');
          await page.goto(`/workflows/${workflowId}/editor`);
          const bar = page.locator('.fc-editor-bar');
          await expect(bar.getByRole('button', { name: 'Enviar para revisão', exact: true })).toBeVisible();
          if (scenario === 'v2') await expect(bar.getByText('baseado na v2', { exact: true })).toBeVisible();
          else await expect(bar.getByRole('button', { name: '1 problema', exact: true })).toBeVisible();
          // The state of the save is there too ("Salvo há…"/"Salvando…"), and the autosave is over before the photo.
          await expect(bar.locator('.fc-editor-save')).toContainText(/Salv/);
          await expect(page.getByText(/Salvando/)).toHaveCount(0);

          // The layout settles on a signal: the boxes are read until they hold.
          let measures = await measure(page);
          await expect
            .poll(async () => {
              measures = await measure(page);
              return measures.actions.top >= measures.start.bottom - EPSILON;
            }, { message: `${width}px: a barra quebrou em duas linhas` })
            .toBe(true);
          const label = `${width}px (${scenario})`;
          expectTwoLines(measures, label);
          expectNothingCut(measures, label);
          expectPanelsWhole(measures, label);
          for (const name of ['Executar lote', 'Rodar testes', 'Simular', 'Enviar para revisão']) {
            expect(measures.items.map((item) => item.name), `${label}: o botão "${name}" está na barra`).toContain(name);
          }

          await inspect(page, `epic12-editor-bar-${scenario}`, theme, width, { mask: clockAreas(page) });
        },
      );
    });
  }

  test.describe(`barra do editor, tema ${theme === 'light' ? 'claro' : 'escuro'}, 1440px`, () => {
    test.use({ colorScheme: theme, viewport: { width: 1440, height: VIEWPORT_HEIGHT } });

    test('a barra que cabe numa linha continua com 48px, as ações ao lado do nome e nada cortado', async ({ page, epic12 }) => {
      test.setTimeout(300_000);
      const { copy, made } = await preparePublishedPair(page, epic12, `Campanha barra 1440 visual e2e ${theme}`);
      await publishFunctionV2(page, epic12, copy.apiOrigin, made.functionId);
      await signInAfterApi(page, epic12, copy.apiOrigin, 'admin');
      await page.goto(`/workflows/${copy.id}/editor`);
      const bar = page.locator('.fc-editor-bar');
      await expect(bar.getByText('baseado na v2', { exact: true })).toBeVisible();
      await expect(bar.getByRole('button', { name: 'Enviar para revisão', exact: true })).toBeVisible();
      await expect(page.getByText(/Salvando/)).toHaveCount(0);

      const measures = await measure(page);
      expectOneLine(measures, '1440px');
      expectNothingCut(measures, '1440px');
      expectPanelsWhole(measures, '1440px');
    });
  });
}
