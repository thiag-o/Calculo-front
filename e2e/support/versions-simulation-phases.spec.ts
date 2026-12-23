// The execution of the simulated API is born `pending` and moves through the phases, as in the backend (F255): the panel shows
// "Na fila", then "Calculando" with nothing counted yet, then the result. The clock of the simulation stands still here, so only
// the reads of the panel move the run on; the clock of the page is fast-forwarded, so no test waits for the 2 s of the polling.
import { Epic2Simulation } from '../epic-2/support/simulation';
import { fixPeriod, triggerDialog } from '../epic-6/support/screens';
import { DATA_MONTH } from '../epic-7/support/campaign';
import { executionPanel, openWorkflow, panelStatus } from '../epic-7/support/screens';
import { expect, test } from './fixtures';
import { signIn } from './screens';
import { VERSIONS_WORKFLOW } from './versions-campaign';
import { VersionsSimulation } from './versions-simulation';

test('o painel passa por "Na fila" e "Calculando" antes do resultado', async ({ page, api, baseURL }, testInfo) => {
  testInfo.skip(api.mode === 'real', 'Só no simulado: as fases do back real passam depressa demais para conferir na tela.');
  test.setTimeout(120_000);
  const shellOrigin = new URL(baseURL ?? 'http://localhost:5173').origin;
  const admin = { ...api.account('admin'), name: 'Administradora Demonstração', roles: { Demonstração: 'Admin' } };
  const session = new Epic2Simulation([admin], shellOrigin);
  const stopped = Date.now();
  const simulation = new VersionsSimulation(shellOrigin, () => stopped);
  await session.install(page);
  await simulation.install(page);
  await page.clock.install();

  await signIn(page, api.account('admin'));
  await openWorkflow(page, VERSIONS_WORKFLOW);
  await page.getByRole('main').getByRole('button', { name: 'Executar lote', exact: true }).first().click();
  const dialog = triggerDialog(page);
  await fixPeriod(dialog, 'periodo', DATA_MONTH);
  await dialog.getByRole('button', { name: 'Executar lote', exact: true }).click();

  const panel = executionPanel(page, VERSIONS_WORKFLOW);
  const poll = () => page.clock.fastForward(2_000);
  await expect(panelStatus(panel)).toHaveText('Na fila');
  await poll();
  await expect(panelStatus(panel)).toHaveText('Calculando');
  await expect(panel.getByRole('button', { name: 'Baixar CSV', exact: true })).toBeDisabled();
  await expect(panel.getByRole('region', { name: 'Fases', exact: true })).toBeVisible();
  // Loading, pre-validating and calculating are all "Calculando" on the screen; the fourth read finds the run ended.
  await expect(async () => {
    await poll();
    await expect(panelStatus(panel)).toHaveText('Com erros', { timeout: 500 });
  }).toPass();
  expect(simulation.unexpected).toEqual([]);
});
