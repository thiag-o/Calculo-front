// The canvas toolbar and the "React Flow" mark (D277, F232): in no width of estilos.md §15 the two boxes cross, and the mark
// stays visible. The proof is the measured boxes (getBoundingClientRect), not the picture. The space that counts is the
// canvas's, not the window's: the Camadas and Propriedades panels (260 and 340px, 220 and 300px from 1280px down) are always
// open in the editor, so a 1440px window leaves the canvas only 840px.
import { mainNavigation } from '../epic-2/support/screens';
import { SAMPLE_WORKFLOW } from '../epic-4/support/simulation';
import { signIn } from '../support/screens';
import { VIEWPORT_HEIGHT, expect, test } from './support';

/** The windows to measure: the three widths of §15, their edges and the steps in between. */
// Below 900px the canvas (window minus the panels, 520px) is narrower than the compact toolbar itself (finding in the report).
const WINDOW_WIDTHS = [1920, 1680, 1536, 1440, 1366, 1281, 1280, 1180, 1100, 1024, 900] as const;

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
  markVisible: boolean;
  compact: boolean;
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
    return {
      canvas: box(canvas),
      toolbar: box(toolbar),
      mark: box(mark),
      markVisible: markStyle !== null && markStyle.display !== 'none' && markStyle.visibility !== 'hidden' && Number(markStyle.opacity) > 0 && box(mark).right > box(mark).left,
      compact: toolbar?.querySelector('.fc-button-text') === null,
    };
  });
}

/** The two boxes share some area. */
function crosses(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

for (const width of WINDOW_WIDTHS) {
  test.describe(`barra do canvas e a marca React Flow, janela de ${width}px`, () => {
    test.use({ viewport: { width, height: VIEWPORT_HEIGHT } });

    test('a barra não toca na marca, a marca continua visível e os botões mantêm o nome', async ({ page, api }) => {
      test.setTimeout(90_000);
      await page.goto('/sign-in');
      await signIn(page, api.account('admin'));
      await mainNavigation(page).getByRole('link', { name: 'Workflows', exact: true }).click();
      await page.getByRole('list', { name: 'Workflows' }).getByRole('button', { name: SAMPLE_WORKFLOW, exact: true }).click();
      await page.locator('header').getByRole('button', { name: 'Abrir editor', exact: true }).click();
      await expect(page.getByRole('region', { name: 'Canvas', exact: true })).toBeVisible();
      const toolbar = page.getByRole('toolbar', { name: 'Incluir bloco' });
      await expect(toolbar).toBeVisible();

      // The layout settles on a signal (the resize observer re-measures the canvas): the boxes are read until they hold.
      let last: Measures | null = null;
      await expect
        .poll(
          async () => {
            last = await measure(page);
            return {
              visible: last.markVisible,
              crossing: crosses(last.toolbar, last.mark),
              insideLeft: last.toolbar.left >= last.canvas.left,
              insideRight: last.toolbar.right <= last.canvas.right,
            };
          },
          {
            message: () => `${width}px: caixas medidas ${JSON.stringify(last)}`,
          },
        )
        .toEqual({ visible: true, crossing: false, insideLeft: true, insideRight: true });

      for (const name of TOOLBAR_BUTTONS) {
        await expect(page.locator('.fc-canvas-toolbar').getByRole('button', { name, exact: true }), `${width}px: botão "${name}"`).toBeVisible();
      }
    });
  });
}
