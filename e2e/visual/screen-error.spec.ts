// Visual proof of the error in place of a screen (F237, project `visual`, simulated mode), in each theme and at the three widths: the
// Home draws with a recent workflow the API sent as `null` (the kind of answer that took the whole page down in the epic 12 rehearsal),
// so the screen fails while it draws. The menu stays and the message takes the place of the screen. Same checks as screens.spec.ts
// (scroll bar, text contrast, menu).
import { signInButton, submitSignIn } from '../support/screens';
import { THEMES, VIEWPORT_HEIGHT, WIDTHS, expect, inspect, test } from './support';

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test.describe(`tema ${theme === 'light' ? 'claro' : 'escuro'}, ${width}px`, () => {
      test.use({ colorScheme: theme, viewport: { width, height: VIEWPORT_HEIGHT } });

      test('uma tela que falha ao desenhar mostra a mensagem e o menu continua', async ({ page, api }) => {
        test.setTimeout(120_000);
        // The preflight and the other calls go on to the simulation; only the GET of the list answers the broken body.
        await page.route(/\/v1\/workflows(\?|$)/, (route) => {
          const request = route.request();
          if (request.method() !== 'GET') return route.fallback();
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            headers: { 'access-control-allow-origin': request.headers().origin ?? '', 'access-control-allow-credentials': 'true', vary: 'Origin' },
            body: JSON.stringify({ items: [null], next_cursor: null }),
          });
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
