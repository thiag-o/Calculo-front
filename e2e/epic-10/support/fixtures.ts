// Fixture of the epic 10 end-to-end tests, on top of the epic 1 one (e2e/support/fixtures.ts): the same files run in both
// projects of playwright.config.ts.
// - simulated (pnpm e2e): the epic 2 simulation keeps the session, with the demonstration Admin, Operador, Configurador,
//   Aprovador and Auditor, and the versions simulation (e2e/support/versions-simulation.ts) answers every other route: the
//   "Campanha de referência — versões" with its v1 published and its five tests, the copies a test makes of it, the tests,
//   the versions and their decisions, the description, the reference files, the simulations and the batch (they end at
//   once), the configuration audit and the bell;
// - real (pnpm e2e:real, from CK10 on): the shell talks to the real backend, with a worker running beside it, the
//   `prepare-local` accounts and its workflows. Every flow works on a copy of the "— versões" made by the test (its tests
//   imported, its v1 published): a copy with a version is never deleted (`409 workflow_has_versions`) and stays, recognizable
//   by the " e2e " in its name. Only a copy that failed before its v1 is deleted at the end.
import type { BrowserContext, Page } from '@playwright/test';
import { Epic2Simulation, type InitialAccount } from '../../epic-2/support/simulation';
import { deleteCreatedWorkflows } from '../../epic-5/support/created-workflows';
import { expect, test as base, type E2EMode, type LoginCredentials } from '../../support/fixtures';
import { VersionsSimulation } from '../../support/versions-simulation';

export { expect };

/** The accounts of the flows (global plan, epic 10): the Admin prepares, the others act by their role. */
export type Epic10Account = 'admin' | 'operator' | 'configurator' | 'approver' | 'auditor';

export interface Epic10 {
  mode: E2EMode;
  account(name: Epic10Account): LoginCredentials;
  /** The name the account shows in the account menu and in the lists: the one `prepare-local` creates, or the simulation's. */
  accountName(name: Epic10Account): string;
  /** A page in a new browser context (no cookies of the test page), with the same simulated API: another person at the same time. */
  newPage(): Promise<Page>;
}

/** The Admin's name: `prepare-local` creates "Admin Demonstração"; the simulation names it in the feminine. */
const ADMIN_NAME = { real: 'Admin Demonstração', simulated: 'Administradora Demonstração' } as const;

type Other = Exclude<Epic10Account, 'admin'>;

const SIMULATED: Record<Other, LoginCredentials & { name: string; role: string }> = {
  operator: { email: 'operador@demo.local', password: 'senha-simulada-operador', name: 'Operador Demonstração', role: 'Operador' },
  configurator: { email: 'configurador@demo.local', password: 'senha-simulada-configurador', name: 'Configurador Demonstração', role: 'Configurador' },
  approver: { email: 'aprovador@demo.local', password: 'senha-simulada-aprovador', name: 'Aprovador Demonstração', role: 'Aprovador' },
  auditor: { email: 'auditor@demo.local', password: 'senha-simulada-auditor', name: 'Auditor Demonstração', role: 'Auditor' },
};

/** The real-mode variables of each account (the `prepare-local` accounts, in ../backend/docs/ambientes.md). */
const REAL: Record<Other, { email: string; defaultEmail: string; password: string }> = {
  operator: { email: 'E2E_OPERATOR_EMAIL', defaultEmail: 'operador@demo.local', password: 'E2E_OPERATOR_PASSWORD' },
  configurator: { email: 'E2E_CONFIGURATOR_EMAIL', defaultEmail: 'configurador@demo.local', password: 'E2E_CONFIGURATOR_PASSWORD' },
  approver: { email: 'E2E_APPROVER_EMAIL', defaultEmail: 'aprovador@demo.local', password: 'E2E_APPROVER_PASSWORD' },
  auditor: { email: 'E2E_AUDITOR_EMAIL', defaultEmail: 'auditor@demo.local', password: 'E2E_AUDITOR_PASSWORD' },
};

function variable(name: string, defaultValue?: string): string {
  const value = process.env[name]?.trim() || defaultValue;
  if (!value) throw new Error(`Modo real: defina ${name} (credenciais do prepare-local do back, em ../backend/docs/ambientes.md).`);
  return value;
}

export const test = base.extend<{ epic10: Epic10 }>({
  // Without the 200 ms entrance animations of dialogs, selects and menus (the design system turns them off with
  // prefers-reduced-motion): Playwright waits for each element to be still before acting.
  reducedMotion: 'reduce',
  epic10: [
    // Depends on `api`: these routes are added after the epic 1 one and therefore answer before it.
    async ({ page, api, baseURL, browser }, use) => {
      const shellOrigin = new URL(baseURL ?? 'http://localhost:5173').origin;
      const simulated = api.mode === 'simulated';
      const accounts: InitialAccount[] = [
        { ...api.account('admin'), name: ADMIN_NAME.simulated, roles: { Demonstração: 'Admin' } },
        ...Object.values(SIMULATED).map(({ email, password, name, role }) => ({ email, password, name, roles: { Demonstração: role } })),
      ];
      const session = simulated ? new Epic2Simulation(accounts, shellOrigin) : null;
      const simulation = simulated ? new VersionsSimulation(shellOrigin) : null;
      await session?.install(page);
      await simulation?.install(page);

      const contexts: BrowserContext[] = [];
      const pages: Page[] = [page];
      await use({
        mode: api.mode,
        account(name) {
          if (name === 'admin') return api.account('admin');
          if (simulated) return { email: SIMULATED[name].email, password: SIMULATED[name].password };
          const names = REAL[name];
          return { email: variable(names.email, names.defaultEmail), password: variable(names.password) };
        },
        accountName: (name) => (name === 'admin' ? ADMIN_NAME[api.mode] : SIMULATED[name].name),
        async newPage() {
          const context = await browser.newContext({ baseURL, reducedMotion: 'reduce' });
          contexts.push(context);
          const other = await context.newPage();
          await session?.install(other);
          await simulation?.install(other);
          pages.push(other);
          return other;
        },
      });

      if (!simulated) {
        const left: string[] = [];
        for (const each of pages) left.push(...(await deleteCreatedWorkflows(each)));
        if (left.length > 0) throw new Error(`Não foi possível apagar o que o teste criou: ${left.join('; ')}.`);
      }
      await Promise.all(contexts.map((context) => context.close()));

      const unexpected = [...(session?.unexpected ?? []), ...(simulation?.unexpected ?? [])];
      if (unexpected.length > 0) throw new Error(`O módulo chamou rotas fora da API simulada: ${unexpected.join(', ')}.`);
    },
    { auto: true },
  ],
});
