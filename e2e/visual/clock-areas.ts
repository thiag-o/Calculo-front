// The texts that vary from run to run in the captures of the simulated server (dates, hours, relative times and ids), painted over in the pixel
// comparison (F134, D45). Shared by the specs that photograph screens with a clock.
import type { Locator, Page } from '@playwright/test';

/** The texts that vary at each run: dates and hours of the simulated server, the relative times and the ids. */
export function clockAreas(page: Page): Locator[] {
  return [
    page.getByText(/\d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}/),
    page.getByText(/\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/),
    page.getByText(/\d{2}\/\d{2} às \d{2}:\d{2}/),
    page.getByText(/\d{2}\/\d{2} \d{2}:\d{2}/),
    page.getByText(/publicada em \d{2}\/\d{2}/),
    page.getByText(/há (instantes|\d)/),
    page.getByText(/ontem \d{2}:\d{2}/),
    page.locator('time'),
    page.locator('[title]').filter({ hasText: /^(Execução )?[0-9a-f]{8}$/ }),
  ];
}
