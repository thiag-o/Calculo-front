// The canvas toolbar and the "React Flow" mark (D277 and D293, F232): in no width the toolbar crosses the mark or the zoom, both stay
// whole inside the canvas, and the names show from 840px of canvas (a 1440px window). The proof is the measured boxes
// (getBoundingClientRect), not the picture. The space that counts is the canvas's, not the window's: the Camadas and Propriedades
// panels (260 and 340px, 220 and 300px from 1280px down) are always open in the editor, so a 1440px window leaves the canvas 840px.
import { mainNavigation } from '../epic-2/support/screens';
import { SAMPLE_WORKFLOW } from '../epic-4/support/simulation';
import { signIn } from '../support/screens';
import { VIEWPORT_HEIGHT, expect, test } from './support';

/** The windows to measure: the edges of the names (1440 and 1439), of the panels (1281 and 1280) and of §15 (1180), the narrow ones and the steps in between. */
const WINDOW_WIDTHS = [1920, 1680, 1536, 1440, 1439, 1366, 1281, 1280, 1180, 1100, 1024, 900, 800, 700] as const;

/** From this canvas width up, the toolbar shows the names of the tools. */
const NAMES_FROM_CANVAS_WIDTH = 840;

/** The names of the toolbar buttons: the same with the labels or without them (compact mode, tooltip only). */
const TOOLBAR_BUTTONS = ['Cálculo', 'Tabela de Decisão', 'Fonte', 'Fonte Múltiplo', 'Estado', 'Agrupar', 'Inserir componente'] as const;

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface Measures {
  canvas: Box;
  toolbar: Box;
  mark: Box;
  zoom: Box;
  markVisible: boolean;
  compact: boolean;
  /** The category squares: the outline of Inserir componente and the solid one of Agrupar. */
  squares: { component: { border: string; background: string }; group: { border: string; background: string } };
}

/** The boxes of the canvas, of the toolbar and of the library's mark, in page coordinates. */
async function measure(page: import('@playwright/test').Page): Promise<Measures> {
  return page.evaluate(() => {
    const box = (element: Element | null): { left: number; right: number; top: number; bottom: number } => {
      const rect = (element ?? document.body).getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
    };
    const canvas = document.querySelector('.fc-canvas .react-flow');
    const toolbar = document.querySelector('.fc-canvas-toolbar');
    const mark = document.querySelector('.fc-canvas .react-flow__attribution');
    const markStyle = mark ? getComputedStyle(mark) : null;
    const squareOf = (name: string) => {
      const square = [...document.querySelectorAll('.fc-canvas-toolbar button')].find((button) => button.getAttribute('aria-label') === name || button.textContent?.trim() === name)?.querySelector('.fc-canvas-category');
      const style = square ? getComputedStyle(square) : null;
      return { border: style?.borderTopWidth ?? '', background: style?.backgroundColor ?? '' };
    };
    return {
      canvas: box(canvas),
      toolbar: box(toolbar),
      mark: box(mark),
      zoom: box(document.querySelector('.fc-canvas-zoom')),
      markVisible: markStyle !== null && markStyle.display !== 'none' && markStyle.visibility !== 'hidden' && Number(markStyle.opacity) > 0 && box(mark).right > box(mark).left,
      compact: toolbar?.querySelector('.fc-button-text') === null,
      squares: { component: squareOf('Inserir componente'), group: squareOf('Agrupar') },
    };
  });
}

/** The two boxes share some area. */
function crosses(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** The cases: every window in the light theme, and the 1440px one also in the dark theme. */
const CASES = [...WINDOW_WIDTHS.map((width) => ({ width, theme: 'light' as const })), { width: 1440, theme: 'dark' as const }];

for (const { width, theme } of CASES) {
  test.describe(`barra do canvas e a marca React Flow, janela de ${width}px, tema ${theme === 'light' ? 'claro' : 'escuro'}`, () => {
    test.use({ viewport: { width, height: VIEWPORT_HEIGHT }, colorScheme: theme });

    test('a barra não toca na marca nem no zoom, tudo cabe no canvas, os nomes seguem a largura do canvas e os botões mantêm o nome', async ({ page, api }) => {
      test.setTimeout(90_000);
      await page.goto('/sign-in');
      await signIn(page, api.account('admin'));
      await mainNavigation(page).getByRole('link', { name: 'Workflows', exact: true }).click();
      await page.getByRole('list', { name: 'Workflows' }).getByRole('button', { name: SAMPLE_WORKFLOW, exact: true }).click();
      await page.locator('header').getByRole('button', { name: 'Abrir editor', exact: true }).click();
      await expect(page.getByRole('region', { name: 'Canvas', exact: true })).toBeVisible();
      await expect(page.getByRole('toolbar', { name: 'Incluir bloco' })).toBeVisible();

      // The layout settles on a signal (the resize observer re-measures the canvas): the boxes are read until they hold.
      let last: Measures;
      await expect
        .poll(
          async () => {
            last = await measure(page);
            const { canvas, toolbar, mark, zoom } = last;
            const inside = (box: Box) => box.left >= canvas.left && box.right <= canvas.right && box.top >= canvas.top && box.bottom <= canvas.bottom;
            const canvasWidth = canvas.right - canvas.left;
            return {
              markVisible: last.markVisible,
              toolbarMarkCrossing: crosses(toolbar, mark),
              toolbarZoomCrossing: crosses(toolbar, zoom),
              toolbarInside: inside(toolbar),
              markInside: inside(mark),
              // The names follow the width of the canvas, not the window's (D293): 840px and up.
              names: !last.compact === canvasWidth >= NAMES_FROM_CANVAS_WIDTH,
              // From 1180 to 1439px of window, without names, centered in the canvas.
              centered: width >= 1180 && width <= 1439 ? Math.abs((toolbar.left + toolbar.right) / 2 - (canvas.left + canvas.right) / 2) <= 1 : true,
              // Inserir componente has the outline square (2px border, nothing inside); Agrupar, the solid one.
              componentSquare: last.squares.component.border === '2px' && last.squares.component.background === 'rgba(0, 0, 0, 0)',
              groupSquare: last.squares.group.border === '0px' && last.squares.group.background !== 'rgba(0, 0, 0, 0)',
            };
          },
          { message: `${width}px: a barra, a marca, o zoom e o canvas medidos` },
        )
        .toEqual({
          markVisible: true,
          toolbarMarkCrossing: false,
          toolbarZoomCrossing: false,
          toolbarInside: true,
          markInside: true,
          names: true,
          centered: true,
          componentSquare: true,
          groupSquare: true,
        });
      // The 1440px window shows the names; the 1439px one does not (the canvas has 840 and 839px).
      if (width === 1440) expect(last!.compact, '1440px mostra os nomes').toBe(false);
      if (width === 1439) expect(last!.compact, '1439px não mostra os nomes').toBe(true);

      for (const name of TOOLBAR_BUTTONS) {
        await expect(page.locator('.fc-canvas-toolbar').getByRole('button', { name, exact: true }), `${width}px: botão "${name}"`).toBeVisible();
      }
    });
  });
}

// The keyboard on the toolbar (D298): Tab reaches the bar, the arrows go between the blocks, Tab goes on to Agrupar and to Inserir
// componente, and the focus shows whole. "Whole" is measured: the focus outline fits inside the canvas and nothing sits over the
// focused button (the element at its center and near its edges is the button itself).
const KEYBOARD_POSITIONS = [
  { width: 1440, place: 'à esquerda' },
  { width: 1280, place: 'centralizada' },
  { width: 800, place: 'acima da marca' },
] as const;

/** What the page says of the focused element: its name, its box with the outline, the canvas box and who is at the points of the button. */
async function focusMeasure(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    const canvas = document.querySelector('.fc-canvas .react-flow')?.getBoundingClientRect();
    if (!element || !canvas) return null;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const reach = style.outlineStyle === 'none' ? 0 : parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    const outline = { left: rect.left - reach, right: rect.right + reach, top: rect.top - reach, bottom: rect.bottom + reach };
    const inset = 3;
    const points = [
      [(rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2],
      [rect.left + inset, rect.top + inset],
      [rect.right - inset, rect.top + inset],
      [rect.left + inset, rect.bottom - inset],
      [rect.right - inset, rect.bottom - inset],
    ] as const;
    const covered = points.filter(([x, y]) => {
      const top = document.elementFromPoint(x!, y!);
      return !(top && element.contains(top));
    }).length;
    return {
      name: element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '',
      inToolbar: element.closest('.fc-canvas-toolbar') !== null,
      outlineInside: outline.left >= canvas.left && outline.right <= canvas.right && outline.top >= canvas.top && outline.bottom <= canvas.bottom,
      hasOutline: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0,
      covered,
      ariaDisabled: element.getAttribute('aria-disabled'),
    };
  });
}

for (const { width, place } of KEYBOARD_POSITIONS) {
  test.describe(`teclado na barra do canvas, janela de ${width}px (${place})`, () => {
    test.use({ viewport: { width, height: VIEWPORT_HEIGHT } });

    test('o Tab chega na barra, as setas andam entre os blocos, o Tab segue para Agrupar e Inserir componente e o foco aparece inteiro', async ({ page, api }) => {
      test.setTimeout(90_000);
      await page.goto('/sign-in');
      await signIn(page, api.account('admin'));
      await mainNavigation(page).getByRole('link', { name: 'Workflows', exact: true }).click();
      await page.getByRole('list', { name: 'Workflows' }).getByRole('button', { name: SAMPLE_WORKFLOW, exact: true }).click();
      await page.locator('header').getByRole('button', { name: 'Abrir editor', exact: true }).click();
      await expect(page.getByRole('toolbar', { name: 'Incluir bloco' })).toBeVisible();
      // The layout settles (the resize observer measures the canvas) before the keys: the toolbar is where it stays.
      await expect.poll(async () => (await measure(page)).markVisible).toBe(true);

      const whole = async (name: string) => {
        const focus = await focusMeasure(page);
        expect(focus, `${width}px: o foco em ${name}`).not.toBeNull();
        expect(focus!.name, `${width}px: quem tem o foco`).toBe(name);
        expect(focus!.inToolbar).toBe(true);
        expect(focus!.hasOutline, `${width}px: ${name} mostra o anel de foco`).toBe(true);
        expect(focus!.outlineInside, `${width}px: o anel de ${name} cabe no canvas`).toBe(true);
        expect(focus!.covered, `${width}px: nada por cima de ${name}`).toBe(0);
        return focus!;
      };

      await test.step('o Tab chega na barra, no primeiro bloco', async () => {
        // From an empty spot of the canvas, the next stops of the keyboard lead to the toolbar (one stop for all the block tools).
        const box = (await page.locator('.fc-canvas .react-flow').boundingBox())!;
        await page.mouse.click(box.x + 12, box.y + 12);
        let reached = false;
        for (let tab = 0; tab < 40 && !reached; tab += 1) {
          await page.keyboard.press('Tab');
          reached = (await focusMeasure(page))?.inToolbar === true;
        }
        expect(reached, `${width}px: o Tab chega na barra`).toBe(true);
        await whole('Cálculo');
      });

      await test.step('as setas andam entre os blocos; o Fim vai ao último e o Início volta ao primeiro', async () => {
        await page.keyboard.press('ArrowRight');
        await whole('Tabela de Decisão');
        await page.keyboard.press('ArrowRight');
        await whole('Fonte');
        await page.keyboard.press('ArrowLeft');
        await whole('Tabela de Decisão');
        await page.keyboard.press('End');
        await whole('Estado');
        await page.keyboard.press('ArrowRight');
        await whole('Cálculo');
      });

      await test.step('o Tab segue para Agrupar (desabilitado sem seleção, mas com o foco) e depois para Inserir componente', async () => {
        await page.keyboard.press('Tab');
        const group = await whole('Agrupar');
        // What the product does today: the button stays focusable, with aria-disabled and the reason, like every disabled button.
        expect(group.ariaDisabled, 'Agrupar sem seleção fica com aria-disabled e recebe o foco').toBe('true');
        await page.keyboard.press('Tab');
        await whole('Inserir componente');
      });
    });
  });
}
