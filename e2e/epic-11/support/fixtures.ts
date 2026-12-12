// Fixture of the epic 11 end-to-end tests, on top of the epic 1 one (e2e/support/fixtures.ts): the same files run in both
// projects of playwright.config.ts.
// - simulated (pnpm e2e): the epic 2 simulation keeps the session, with the demonstration Admin, Operador, Configurador,
//   Aprovador and Auditor. The rest depends on the `world` of the spec:
//   - `versions` (the default): the versions simulation (e2e/support/versions-simulation.ts) with the "Campanha de referência
//     — versões" and the "— falhas" (e2e/support/failures-campaign.ts): the copies, the versions, the batch, the simulation
//     without a file, the reprocessing with its diff and its confirmation, the failure retry, the dismissals, the bell and
//     "Precisa de você". Its clock can be moved forward (`advanceClock`): the deadline of a reprocessing passes;
//   - `states`: the states simulation (e2e/support/states-simulation.ts) with the "— orçamento" and its state, where an
//     execution of the budget is reprocessed and the proposal of the cascade adjusts the state;
// - real (pnpm e2e:real, from CK11 on): the shell talks to the real backend, with a worker and the scheduler running beside it,
//   the `prepare-local` accounts and its workflows. Every flow works on copies made by the test: of the "— versões" (its v1
//   published and the v2 published by the helper), of the "— falhas" and of the "— orçamento" with a new state. A copy with a
//   version is never deleted (`409 workflow_has_versions`) and stays, recognizable by the " e2e " in its name.
import type { BrowserContext, Page } from '@playwright/test';
import { Epic2Simulation, type InitialAccount } from '../../epic-2/support/simulation';
import { deleteCreatedWorkflows } from '../../epic-5/support/created-workflows';
import { useApiAs } from '../../epic-10/support/screens';
import { expect, test as base, type E2EMode, type LoginCredentials } from '../../support/fixtures';
import { simulationNow } from '../../support/simulation-clock';
import { StatesSimulation } from '../../support/states-simulation';
import { VersionsSimulation } from '../../support/versions-simulation';

export { expect };

/** The accounts of the flows (global plan, epic 11): the Admin prepares, the others act by their role. */
export type Epic11Account = 'admin' | 'operator' | 'configurator' | 'approver' | 'auditor';

/** The simulated API a spec runs on: the versions and the "— falhas", or the budget with its state. */
export type Epic11World = 'versions' | 'states';

export interface Epic11 {
  mode: E2EMode;
  account(name: Epic11Account): LoginCredentials;
  /** The name the account shows in the account menu and in the lists: the one `prepare-local` creates, or the simulation's. */
  accountName(name: Epic11Account): string;
  /** A page in a new browser context (no cookies of the test page), with the same simulated API: another person at the same time. */
  newPage(): Promise<Page>;
  /** Moves the clock of the simulated API forward by `ms` (the deadline of a reprocessing passes). Simulated mode only. */
  advanceClock(ms: number): void;
}

/** The Admin's name: `prepare-local` creates "Admin Demonstração"; the simulation names it in the feminine. */
const ADMIN_NAME = { real: 'Admin Demonstração', simulated: 'Administradora Demonstração' } as const;

type Other = Exclude<Epic11Account, 'admin'>;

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

/** What a removal at the end may meet and leave: a copy with a version, that ran or that has a state. */
const KEPT = ['409 workflow_has_versions', '409 workflow_has_executions', '409 workflow_has_states'];

interface Installable {
  readonly unexpected: readonly string[];
  install(page: Page): Promise<void>;
}

export const test = base.extend<{ world: Epic11World; epic11: Epic11 }>({
  world: ['versions', { option: true }],
  // Without the 200 ms entrance animations of dialogs, selects and menus (the design system turns them off with
  // prefers-reduced-motion): Playwright waits for each element to be still before acting.
  reducedMotion: 'reduce',
  epic11: [
    // Depends on `api`: these routes are added after the epic 1 one and therefore answer before it.
    async ({ page, api, baseURL, browser, world }, use) => {
      const shellOrigin = new URL(baseURL ?? 'http://localhost:5173').origin;
      const simulated = api.mode === 'simulated';
      const accounts: InitialAccount[] = [
        { ...api.account('admin'), name: ADMIN_NAME.simulated, roles: { Demonstração: 'Admin' } },
        ...Object.values(SIMULATED).map(({ email, password, name, role }) => ({ email, password, name, roles: { Demonstração: role } })),
      ];
      // The clock of the simulated API: the one of the simulated servers (frozen in the visual proof), plus what the test moved.
      let moved = 0;
      const now = () => simulationNow() + moved;
      const simulations: Installable[] = simulated
        ? [
            new Epic2Simulation(accounts, shellOrigin),
            world === 'states' ? new StatesSimulation(shellOrigin, now) : new VersionsSimulation(shellOrigin, now, { failures: true }),
          ]
        : [];
      for (const simulation of simulations) await simulation.install(page);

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
          for (const simulation of simulations) await simulation.install(other);
          pages.push(other);
          return other;
        },
        advanceClock(ms) {
          if (!simulated) throw new Error('O relógio só anda no modo simulado.');
          moved += ms;
        },
      });

      try {
        if (!simulated) {
          // The removal is the Admin's (the page may end with another role); a copy that has a version, ran or has a state
          // is not deleted and stays, with " e2e " in its name.
          const left: string[] = [];
          for (const each of pages) {
            if (api.apiUrl && each.url().startsWith('http')) await useApiAs(each, api.apiUrl, api.account('admin')).catch(() => undefined);
            left.push(...(await deleteCreatedWorkflows(each)).filter((failure) => !KEPT.some((kept) => failure.includes(kept))));
          }
          if (left.length > 0) throw new Error(`Não foi possível apagar o que o teste criou: ${left.join('; ')}.`);
        }
      } finally {
        await Promise.all(contexts.map((context) => context.close()));
      }

      const unexpected = simulations.flatMap((simulation) => simulation.unexpected);
      if (unexpected.length > 0) throw new Error(`O módulo chamou rotas fora da API simulada: ${unexpected.join(', ')}.`);
    },
    { auto: true },
  ],
});
