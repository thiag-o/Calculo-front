// Visual proof of the error in place of a screen that takes the whole module (F237, D327, project `visual`, simulated mode): the editor
// fails while it draws, so the message has **Tentar de novo** and **Voltar** and there is no menu. Each theme, at the three widths,
// with the same checks as screens.spec.ts (scroll bar, text contrast). The failure is a stand-in for a bug of the editor: a date
// call of the editor's bar fails on its own route (a broken API body is not an option: the fixture checks every response
// against the contract).
import { mainNavigation } from '../epic-2/support/screens';
import { SAMPLE_WORKFLOW } from '../epic-4/support/simulation';
import { signIn } from '../support/screens';
import { THEMES, VIEWPORT_HEIGHT, WIDTHS, expect, inspect, test } from './support';

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test.describe(`tema ${theme === 'light' ? 'claro' : 'escuro'}, ${width}px`, () => {
      test.use({ colorScheme: theme, viewport: { width, height: VIEWPORT_HEIGHT } });

      test('o editor que falha ao desenhar mostra a mensagem em tela cheia, com Voltar', async ({ page, api }) => {
        test.setTimeout(120_000);
        // "Salvo há 1 h" in the bar of the editor is worked out from dates: on the editor route, that call fails.
        await page.addInitScript(() => {
          const getDate = Date.prototype.getDate;
          Date.prototype.getDate = function (this: Date) {
            if (window.location.pathname.endsWith('/editor')) throw new TypeError("Cannot read properties of undefined (reading 'name')");
            return getDate.call(this);
          };
        });
        await signIn(page, api.account('admin'));
        await mainNavigation(page).getByRole('link', { name: 'Workflows', exact: true }).click();
        await page.getByRole('list', { name: 'Workflows' }).getByRole('button', { name: SAMPLE_WORKFLOW, exact: true }).click();
        await expect(page.getByRole('heading', { level: 1, name: SAMPLE_WORKFLOW, exact: true })).toBeVisible();
        await page.locator('header').getByRole('button', { name: 'Abrir editor', exact: true }).click();

        const message = page.getByRole('alert').filter({ hasText: 'Não foi possível mostrar esta tela.' });
        await expect(message).toBeVisible();
        await expect(message).toBeFocused();
        await expect(page.getByRole('button', { name: 'Tentar de novo', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Voltar', exact: true })).toBeVisible();
        await expect(page.getByRole('navigation', { name: 'Navegação principal' })).toHaveCount(0);
        await inspect(page, 'screen-error-full', theme, width);

        await page.getByRole('button', { name: 'Voltar', exact: true }).click();
        await expect(page.getByRole('heading', { level: 1, name: SAMPLE_WORKFLOW, exact: true })).toBeVisible();
      });
    });
  }
}
