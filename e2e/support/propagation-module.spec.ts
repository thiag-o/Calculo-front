// Epic 14 · integration on the simulated API (F264): the Admin reprocesses the origin (A), confirms it, asks for the
// reprocessing of the closing by note (B) in **Dependentes**, confirms it and sees B "Em dia" and the summary (C) "Pronto" in
// the list of A. Also: the executions of A and of B by their address with and without `executions.reprocess`, the origin that
// delivers again before B is confirmed, and the result that expires on the clock of the simulation. The states are kept by
// versions-simulation-propagation.ts, with the contract's examples. Simulated mode only: the real flows are e2e/epic-14/ (F265).
import type { Page } from '@playwright/test';
import { Epic2Simulation } from '../epic-2/support/simulation';
import { expect, test as base, type LoginCredentials } from './fixtures';
import { signIn } from './screens';
import { freezeSimulationClock } from './simulation-clock';
import { VersionsSimulation } from './versions-simulation';
import { PROPAGATION } from './versions-simulation-propagation';

const AUDITOR = { email: 'auditor@demo.local', password: 'senha-simulada-auditor' };

const test = base.extend<{ propagation: { account: (role: 'admin' | 'auditor') => LoginCredentials; simulation: VersionsSimulation } }>({
  reducedMotion: 'reduce',
  propagation: [
    async ({ page, api, baseURL }, use, testInfo) => {
      testInfo.skip(api.mode === 'real', 'Só no simulado: os fluxos reais do épico 14 são os de e2e/epic-14/ (F265).');
      const shellOrigin = new URL(baseURL ?? 'http://localhost:5173').origin;
      const session = new Epic2Simulation(
        [
          { ...api.account('admin'), name: 'Administradora Demonstração', roles: { Demonstração: 'Admin' } },
          { ...AUDITOR, name: 'Auditor Demonstração', roles: { Demonstração: 'Auditor' } },
        ],
        shellOrigin,
      );
      const simulation = new VersionsSimulation(shellOrigin);
      simulation.seedPropagation();
      await session.install(page);
      await simulation.install(page);

      await use({ account: (role) => (role === 'admin' ? api.account('admin') : AUDITOR), simulation });

      freezeSimulationClock(null);
      const unexpected = [...session.unexpected, ...simulation.unexpected];
      if (unexpected.length > 0) throw new Error(`O módulo chamou rotas fora da API simulada: ${unexpected.join(', ')}.`);
    },
    { auto: true },
  ],
});

const panelTitle = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const dependents = (page: Page) => page.getByRole('region', { name: 'Dependentes', exact: true });
const line = (page: Page, name: string) => dependents(page).getByRole('listitem').filter({ has: page.getByRole('button', { name, exact: true }) });
const reprocessButton = (page: Page) => page.getByRole('button', { name: 'Reprocessar', exact: true });
const confirmButton = (page: Page) => page.getByRole('button', { name: 'Confirmar entrega', exact: true });

/** **Reprocessar** of the panel that is open, through its dialog; returns the address of the new reprocessing. */
async function reprocess(page: Page): Promise<string> {
  const origin = page.url();
  await reprocessButton(page).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reprocessar', exact: true }).click();
  await expect(page).not.toHaveURL(origin);
  await expect(page.getByText(/^Aguardando confirmação/).first()).toBeVisible();
  return new URL(page.url()).pathname;
}

async function confirm(page: Page): Promise<void> {
  await confirmButton(page).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar entrega', exact: true }).click();
}

async function delivered(page: Page): Promise<void> {
  await confirm(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Com erros', { exact: true }).first()).toBeVisible({ timeout: 20_000 });
}

/** Chooses one dependent, asks for its reprocessing and opens the one created; returns its address. */
async function propagate(page: Page, name: string): Promise<string> {
  await dependents(page).getByRole('checkbox', { name: new RegExp(`^Selecionar ${name}`) }).check();
  await dependents(page).getByRole('button', { name: 'Reprocessar dependentes', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Reprocessar 1 dependente?' });
  await dialog.getByRole('button', { name: 'Reprocessar dependentes', exact: true }).click();
  const origin = page.url();
  await page.getByRole('dialog').getByRole('button', { name: /^Abrir execução/ }).click();
  await expect(page).not.toHaveURL(origin);
  await expect(panelTitle(page, name)).toBeVisible();
  return new URL(page.url()).pathname;
}

test('reprocessar A, propagar a B e confirmar: B fica Em dia e C fica Pronto na lista de A', async ({ page, propagation }) => {
  test.setTimeout(120_000);
  await signIn(page, propagation.account('admin'));
  await page.goto(`/executions/${PROPAGATION.origin.run}`);
  await expect(panelTitle(page, PROPAGATION.origin.name)).toBeVisible();

  const reprocessedOrigin = await reprocess(page);
  await delivered(page);

  await test.step('a lista de A: a rede impedida, o fechamento pronto e o resumo à espera dele', async () => {
    await expect(line(page, PROPAGATION.network.name)).toContainText('Impedido');
    await expect(line(page, PROPAGATION.closing.name)).toContainText('Pronto');
    await expect(line(page, PROPAGATION.summary.name)).toContainText('Impedido');
  });

  const closing = await propagate(page, PROPAGATION.closing.name);
  await expect(page.getByText(`Propagado de ${PROPAGATION.origin.name}, v2`)).toBeVisible();

  await test.step('a execução de B pela URL direta, com e sem executions.reprocess', async () => {
    await page.goto(closing);
    await expect(confirmButton(page)).toBeVisible();
    await page.context().clearCookies();
    await signIn(page, propagation.account('auditor'));
    await page.goto(closing);
    await expect(page.getByText(/^Aguardando confirmação/).first()).toBeVisible();
    await expect(confirmButton(page)).toHaveCount(0);
    await page.goto(reprocessedOrigin);
    await expect(line(page, PROPAGATION.closing.name)).toContainText('Pendente');
    await expect(dependents(page).getByRole('checkbox')).toHaveCount(0);
    await expect(dependents(page).getByRole('button', { name: 'Reprocessar dependentes' })).toHaveCount(0);
    await page.context().clearCookies();
    await signIn(page, propagation.account('admin'));
  });

  await page.goto(closing);
  await delivered(page);
  await page.goto(reprocessedOrigin);
  await expect(line(page, PROPAGATION.closing.name)).toContainText('Em dia');
  await expect(line(page, PROPAGATION.summary.name)).toContainText('Pronto');

  await test.step('o nome do dependente abre o workflow', async () => {
    await line(page, PROPAGATION.summary.name).getByRole('button', { name: PROPAGATION.summary.name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/workflows/${PROPAGATION.summary.id}$`));
  });
});

test('a origem entrega de novo antes de B confirmar: nada é entregue', async ({ page, propagation }) => {
  test.setTimeout(120_000);
  await signIn(page, propagation.account('admin'));
  await page.goto(`/executions/${PROPAGATION.origin.run}`);
  const first = await reprocess(page);
  await delivered(page);
  const closing = await propagate(page, PROPAGATION.closing.name);

  await page.goto(first);
  await reprocess(page);
  await delivered(page);

  await page.goto(closing);
  await confirm(page);
  await expect(page.getByText(`${PROPAGATION.origin.name} entregou de novo este período depois do cálculo.`, { exact: false })).toBeVisible();
  await expect(page.getByText(/^Aguardando confirmação/).first()).toBeVisible();
});

test('o resultado vence no relógio da simulação: os dependentes ficam impedidos', async ({ page, propagation }) => {
  await signIn(page, propagation.account('admin'));
  await page.goto(`/executions/${PROPAGATION.origin.run}`);
  const reprocessed = await reprocess(page);
  await delivered(page);

  freezeSimulationClock(Date.now() + 8 * 24 * 60 * 60 * 1000);
  await page.goto(reprocessed);
  await expect(line(page, PROPAGATION.closing.name)).toContainText('O resultado desta execução não está mais guardado.');
  await expect(dependents(page).getByRole('checkbox')).toHaveCount(0);
});

test('o Calcular corta a lista em 100 e a cascata recusada responde com o código do contrato', async ({ page, propagation }) => {
  await signIn(page, propagation.account('admin'));
  const answers = await page.evaluate(
    async ([workflow]) => {
      const csrf = /fc_csrf=([^;]+)/.exec(document.cookie)?.[1] ?? '';
      const post = async (path: string, body: unknown) => {
        const response = await fetch(`http://localhost:8000${path}`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify(body) });
        return { status: response.status, body: (await response.json()) as Record<string, unknown> };
      };
      return [await post(`/v1/workflows/${workflow}/versions/2/unit-runs`, { record_key: { id: '1' } }), await post(`/v1/states/${workflow}/cascade-simulations`, {})];
    },
    [PROPAGATION.closing.id],
  );
  expect(answers[0]!.status).toBe(200);
  expect(JSON.stringify(answers[0]!.body)).toContain('"inputs_truncated":{"itens_nota":101');
  expect(answers[1]).toMatchObject({ status: 409, body: { code: 'cascade_list_unavailable' } });
});
