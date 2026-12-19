// Visual proof of the error in place of a screen (F237, project `visual`, simulated mode), in each theme and at the three widths: the
// Home draws with a call that throws, a stand-in for the TypeError that took the whole page down in the epic 12 rehearsal (a broken API
// body is not an option: the fixture checks every response against the contract). The menu stays and the message takes the place of the
// screen. Same checks as screens.spec.ts (scroll bar, text contrast, menu).
import { signInButton, submitSignIn } from '../support/screens';
import { THEMES, VIEWPORT_HEIGHT, WIDTHS, expect, inspect, test } from './support';

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test.describe(`tema ${theme === 'light' ? 'claro' : 'escuro'}, ${width}px`, () => {
      test.use({ colorScheme: theme, viewport: { width, height: VIEWPORT_HEIGHT } });

      test('uma tela que falha ao desenhar mostra a mensagem e o menu continua', async ({ page, api }) => {
        test.setTimeout(120_000);
        // The date of the recent workflows ("há 2 h") is worked out while the Home draws: on that route, that call fails, as a bug of the screen would.
        await page.addInitScript(() => {
          const getDate = Date.prototype.getDate;
          Date.prototype.getDate = function (this: Date) {
            if (window.location.pathname.endsWith('/home')) throw new TypeError("Cannot read properties of undefined (reading 'name')");
            return getDate.call(this);
          };
        });
        await page.goto('/sign-in');
        await expect(signInButton(page)).toBeVisible({ timeout: 30_000 });
        expect((await submitSignIn(page, api.account('admin'))).status(), 'o login deveria dar certo').toBe(200);

        const message = page.getByRole('alert').filter({ hasText: 'Não foi possível mostrar esta tela.' });
        await expect(message).toBeVisible();
        await expect(message).toBeFocused();
        await expect(page.getByRole('button', { name: 'Tentar de novo', exact: true })).toBeVisible();
        await expect(page.getByRole('navigation', { name: 'Navegação principal' })).toBeVisible();
        await inspect(page, 'screen-error', theme, width, { menu: true });
      });
    });
  }
}
