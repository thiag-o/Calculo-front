// The bar on top of the editor when its items do not fit on one line (D307, D313, F234; estilos.md §15): the name and the state go on
// the first line, the actions on the second, at the right edge, and no button is cut. The proof is the measured boxes
// (getBoundingClientRect) of each button against the window and the bar, and the photo; the canvas and the panels below the bar are
// measured too, because a bar that grows must not push them out of the window nor cut them.
// - 900px: the workflow with "baseado na v2" and the state of the save in the bar (the case F221 saw "Enviar para revisão" cut);
// - 1180px: the workflow with "1 problema" in the bar (the same cut, F221);
// - 1440px: the same bar as in 900px, which fits on one line: nothing changes (48px, one line, no photo here: the other screens at
//   1440px already have the bar in their captures).
import type { Page } from '@playwright/test';
import { callApi } from '../epic-2/support/screens';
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
          await expectPlainName(page, label);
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
      await expectPlainName(page, '1440px');
    });
  });
}

// --- The long name (D317, F235) -----------------------------------------------------------------------------------------------------

/** A workflow name of 130 characters (the " e2e " is what marks a copy made by a test). */
const LONG_NAME = `${'Campanha com um nome muito longo para provar que ele encolhe na barra do editor sem empurrar o estado e os botões e2e '}`.padEnd(129, 'x') + 'Z';

/** The narrowest the name may get: it shrinks with an ellipsis, it never disappears. */
const MIN_NAME_WIDTH = 96;

/** The name in the bar: how wide it is, whether the text is cut and whether it is a stop of the Tab order. */
async function measureName(page: Page): Promise<{ box: Box; clientWidth: number; scrollWidth: number; ellipsis: string; tabIndex: string | null; trigger: string | null }> {
  return page.locator('.fc-editor-crumb-current').evaluate((name) => {
    const rect = name.getBoundingClientRect();
    return {
      box: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
      clientWidth: name.clientWidth,
      scrollWidth: name.scrollWidth,
      ellipsis: getComputedStyle(name).textOverflow,
      tabIndex: name.getAttribute('tabindex'),
      trigger: name.getAttribute('data-state'),
    };
  });
}

/** The tooltip opens 300ms after the pointer (about 18 frames): the frames it is watched for, with room to spare. */
const TOOLTIP_FRAMES = 45;

/** Whether a tooltip showed up in the page over the next `frames` animation frames. */
async function tooltipSeenOverFrames(page: Page, frames: number): Promise<boolean> {
  return page.evaluate(
    (count) =>
      new Promise<boolean>((resolve) => {
        const step = (left: number) => {
          if (document.querySelector('.fc-tooltip')) return resolve(true);
          if (left === 0) return resolve(false);
          requestAnimationFrame(() => step(left - 1));
        };
        step(count);
      }),
    frames,
  );
}

/** A short name stays as it was: not a stop of the Tab order, whole in its box, and the pointer over it opens no tooltip. */
async function expectPlainName(page: Page, label: string): Promise<void> {
  const name = await measureName(page);
  expect(name.tabIndex, `${label}: o nome curto não é uma parada do Tab`).toBeNull();
  expect(name.scrollWidth, `${label}: o nome curto cabe inteiro`).toBeLessThanOrEqual(name.clientWidth);
  await page.locator('.fc-editor-crumb-current').hover();
  expect(await tooltipSeenOverFrames(page, TOOLTIP_FRAMES), `${label}: o nome curto não abre tooltip`).toBe(false);
}

test.describe('barra do editor, nome de 130 caracteres, tema claro', () => {
  test('o nome encolhe com reticências, vai inteiro no tooltip e no leitor de tela, e "Rascunho", "baseado na vN", o salvamento e os botões ficam na janela a 900, 1180 e 1440 px', async ({ page, epic12 }) => {
    test.setTimeout(300_000);
    expect(LONG_NAME).toHaveLength(130);
    const { copy, made } = await preparePublishedPair(page, epic12, LONG_NAME);
    await publishFunctionV2(page, epic12, copy.apiOrigin, made.functionId);
    await signInAfterApi(page, epic12, copy.apiOrigin, 'admin');
    await page.setViewportSize({ width: 900, height: VIEWPORT_HEIGHT });
    await page.goto(`/workflows/${copy.id}/editor`);
    const bar = page.locator('.fc-editor-bar');
    await expect(bar.getByRole('button', { name: 'Enviar para revisão', exact: true })).toBeVisible();
    await expect(bar.getByText('baseado na v2', { exact: true })).toBeVisible();
    await expect(page.getByText(/Salvando/)).toHaveCount(0);
    const name = page.locator('.fc-editor-crumb-current');
    // For the screen reader the name is whole, in the path.
    await expect(page.getByRole('navigation', { name: 'Você está em' })).toContainText(LONG_NAME);
    await expect(name).toHaveText(LONG_NAME);

    for (const width of [900, 1180, 1440]) {
      await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
      const label = `${width}px, nome longo`;
      // The layout settles on a signal: the name is cut (or not) and the bar knows it, the Tab stop follows the cut.
      await expect
        .poll(async () => {
          const item = await measureName(page);
          return (item.scrollWidth > item.clientWidth) === (item.tabIndex === '0');
        }, { message: `${label}: a barra sabe se o nome está cortado` })
        .toBe(true);
      const shown = await measureName(page);
      const isCut = shown.scrollWidth > shown.clientWidth;
      // At 900 and 1180px the 130 characters do not fit: they are cut with an ellipsis. At 1440px they may just fit, and then nothing is cut.
      if (width < 1440) expect(isCut, `${label}: o nome encolheu`).toBe(true);
      expect(shown.ellipsis, `${label}: o nome corta com reticências`).toBe('ellipsis');
      expect(shown.clientWidth, `${label}: o nome não encolhe até sumir`).toBeGreaterThanOrEqual(MIN_NAME_WIDTH);

      const measures = await measure(page);
      expectNothingCut(measures, label);
      expectPanelsWhole(measures, label);
      expect(measures.start.right, `${label}: o grupo do nome termina dentro da janela`).toBeLessThanOrEqual(measures.window.width + EPSILON);
      // "Rascunho", "baseado na vN" and the state of the save are in sight: they are in the window, in the bar.
      for (const [what, locator] of [
        ['"Rascunho"', bar.getByText('Rascunho', { exact: true })],
        ['"baseado na v2"', bar.getByText('baseado na v2', { exact: true })],
        ['o estado do salvamento', bar.locator('.fc-editor-save')],
      ] as const) {
        const box = await locator.boundingBox();
        expect(box, `${label}: ${what} está na tela`).not.toBeNull();
        expect(box!.x, `${label}: ${what} não passa da borda esquerda`).toBeGreaterThanOrEqual(-EPSILON);
        expect(box!.x + box!.width, `${label}: ${what} não passa da borda direita (${width}px)`).toBeLessThanOrEqual(width + EPSILON);
      }
      expect(await measureName(page).then((item) => item.box.right), `${label}: o nome termina antes da borda direita`).toBeLessThanOrEqual(width);

      if (!isCut) {
        // A name that fits is plain text: no tooltip, no extra stop of the Tab order.
        await name.hover();
        expect(await tooltipSeenOverFrames(page, TOOLTIP_FRAMES), `${label}: o nome inteiro não abre tooltip`).toBe(false);
        continue;
      }
      // The whole name is in the tooltip, by the pointer and by the keyboard.
      await name.hover();
      await expect(page.locator('.fc-tooltip')).toHaveText(LONG_NAME);
      // The pointer leaves for the middle of the page (steps: the tooltip closes by what the pointer crosses on the way).
      await page.mouse.move(width / 2, VIEWPORT_HEIGHT - 100, { steps: 10 });
      await expect(page.locator('.fc-tooltip')).toHaveCount(0);
      // By the keyboard it is one stop of the Tab order, right after "Workflows", and the tooltip opens with the focus.
      await bar.getByRole('button', { name: 'Workflows', exact: true }).focus();
      await page.keyboard.press('Tab');
      await expect(name, `${label}: o Tab vai do caminho ao nome`).toBeFocused();
      await expect(page.locator('.fc-tooltip')).toHaveText(LONG_NAME);
      await page.keyboard.press('Escape');
      await expect(page.locator('.fc-tooltip')).toHaveCount(0);
      await page.keyboard.press('Tab');
      await expect(name, `${label}: o nome é uma parada só`).not.toBeFocused();
      await expect(bar.locator(':focus'), `${label}: depois do nome vem o resto da barra`).toHaveCount(1);
    }
  });
});

// --- The bar stays quiet at any width, with any name (F235, attempt 2) ---------------------------------------------------------------
// Measuring whether the name is cut must not change what is measured: a name shorter than the floor of the name once made the bar flip
// between cut and not cut with no end (React error 185, the editor blank). Here the bar is crossed from 1440px to 400px and back, with
// names of 4, 8, 12, 20 and 130 characters, with "baseado na v2" and with "1 problema": at each stop the editor is on screen, the
// console has no error and the bar has no DOM mutation once it settled.

const NAMES_BY_LENGTH = ['Camp', 'Campanha', 'Campanha 123', 'Campanha de vendas 2', LONG_NAME];
const SWEEP_WIDTHS = [1440, 1180, 900, 700, 600, 500, 400];
/** Animation frames without a mutation in the bar that mean it is quiet. */
const QUIET_FRAMES = 6;

/** How many DOM mutations the bar had over the next `frames` animation frames. */
async function barMutations(page: Page, frames: number): Promise<number> {
  return page.evaluate(
    (count) =>
      new Promise<number>((resolve) => {
        const bar = document.querySelector('.fc-editor-bar');
        if (!bar) return resolve(-1);
        let mutations = 0;
        const observer = new MutationObserver((records) => {
          mutations += records.length;
        });
        observer.observe(bar, { subtree: true, childList: true, attributes: true, characterData: true });
        const step = (left: number) => {
          if (left === 0) {
            observer.disconnect();
            resolve(mutations);
          } else requestAnimationFrame(() => step(left - 1));
        };
        step(count);
      }),
    frames,
  );
}

/** The editor is on screen at this width, the console has no error and the bar settles to zero mutations. */
async function expectQuietBar(page: Page, errors: string[], label: string): Promise<void> {
  await expect(page.locator('.fc-editor-bar').getByRole('button', { name: 'Enviar para revisão', exact: true }), `${label}: o editor está na tela`).toBeVisible();
  await expect.poll(() => barMutations(page, QUIET_FRAMES), { message: `${label}: a barra assenta, sem mutações` }).toBe(0);
  expect(errors, `${label}: nenhum erro no console`).toEqual([]);
}

/** The browser's own console error for a 409 on `POST …/draft/test-runs` (the message carries the status, its location the URL). */
function isDraftTestRunConflict(text: string, url: string): boolean {
  return text.includes('409') && /\/draft\/test-runs$/.test(new URL(url, 'http://localhost').pathname);
}

for (const scenario of ['v2', 'problem'] as const) {
  test.describe(`barra do editor, nomes de 4 a 130 caracteres, ${scenario === 'v2' ? '"baseado na v2"' : '"1 problema"'}, de 1440 a 400 px e de volta`, () => {
    test('em cada largura o editor aparece, o console fica sem erro e a barra fica quieta', async ({ page, epic12 }) => {
      test.setTimeout(600_000);
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() !== 'error') return;
        // Temporary (F253 removes it): with "1 problema" the editor asks for a test run of the draft and the back answers 409, which the
        // browser logs. Only that status, on that route, and only in the "problem" case; anything else is still an error.
        if (scenario === 'problem' && isDraftTestRunConflict(message.text(), message.location().url)) return;
        errors.push(message.text().slice(0, 200));
      });
      page.on('pageerror', (error) => errors.push(error.message.slice(0, 200)));
      let workflowId: string;
      let apiOrigin: string;
      if (scenario === 'v2') {
        const { copy, made } = await preparePublishedPair(page, epic12, `Campanha barra quieta v2 visual e2e ${scenario}`);
        await publishFunctionV2(page, epic12, copy.apiOrigin, made.functionId);
        workflowId = copy.id;
        apiOrigin = copy.apiOrigin;
      } else {
        const copy = await prepareComponentizeCopy(page, epic12, `Campanha barra quieta problema visual e2e ${scenario}`);
        await componentizeThroughApi(page, copy, 'Pontuação barra');
        workflowId = copy.id;
        apiOrigin = copy.apiOrigin;
      }
      await signInAfterApi(page, epic12, apiOrigin, 'admin');
      for (const name of NAMES_BY_LENGTH) {
        // The copy is named for the test (" e2e " in the name); here it takes the name of the case.
        const renamed = await callApi(page, apiOrigin, 'PUT', `/v1/workflows/${workflowId}`, { name, objective: null });
        expect(renamed.status, `renomear para ${name.length} caracteres`).toBe(200);
        await page.setViewportSize({ width: 1440, height: VIEWPORT_HEIGHT });
        await page.goto(`/workflows/${workflowId}/editor`);
        const bar = page.locator('.fc-editor-bar');
        await expect(bar.getByRole('button', { name: 'Enviar para revisão', exact: true })).toBeVisible();
        if (scenario === 'v2') await expect(bar.getByText('baseado na v2', { exact: true })).toBeVisible();
        else await expect(bar.getByRole('button', { name: '1 problema', exact: true })).toBeVisible();
        await expect(page.getByText(/Salvando/)).toHaveCount(0);
        for (const width of [...SWEEP_WIDTHS, ...[...SWEEP_WIDTHS].reverse().slice(1)]) {
          await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
          await expectQuietBar(page, errors, `${name.length} caracteres, ${width}px`);
        }
      }
    });
  });
}

test.describe('barra do editor, o foco no nome cortado', () => {
  test('quando a janela alarga e o nome passa a caber, o foco continua no nome', async ({ page, epic12 }) => {
    test.setTimeout(300_000);
    const { copy, made } = await preparePublishedPair(page, epic12, LONG_NAME);
    await publishFunctionV2(page, epic12, copy.apiOrigin, made.functionId);
    await signInAfterApi(page, epic12, copy.apiOrigin, 'admin');
    await page.setViewportSize({ width: 900, height: VIEWPORT_HEIGHT });
    await page.goto(`/workflows/${copy.id}/editor`);
    const bar = page.locator('.fc-editor-bar');
    await expect(bar.getByRole('button', { name: 'Enviar para revisão', exact: true })).toBeVisible();
    await expect(page.getByText(/Salvando/)).toHaveCount(0);
    const name = page.locator('.fc-editor-crumb-current');
    await expect.poll(async () => (await measureName(page)).tabIndex, { message: 'a 900px o nome está cortado, é uma parada do Tab' }).toBe('0');
    await bar.getByRole('button', { name: 'Workflows', exact: true }).focus();
    await page.keyboard.press('Tab');
    await expect(name).toBeFocused();
    // The window gets wider than the name needs: it is whole now, and the focus stays where it was.
    await page.setViewportSize({ width: 1440, height: VIEWPORT_HEIGHT });
    await expect.poll(async () => { const item = await measureName(page); return item.scrollWidth <= item.clientWidth; }, { message: 'a 1440px o nome cabe inteiro' }).toBe(true);
    await expect(name, 'o foco não cai no body quando o nome passa a caber').toBeFocused();
    // Out of the name, it is plain text again: no stop of the Tab order.
    await page.keyboard.press('Tab');
    await expect(name).not.toBeFocused();
    await expect.poll(async () => (await measureName(page)).tabIndex, { message: 'sem o foco, o nome inteiro deixa de ser parada do Tab' }).toBeNull();
  });
});
