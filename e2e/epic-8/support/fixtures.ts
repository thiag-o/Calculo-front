// Fixture of the epic 8 end-to-end tests, on top of the epic 1 one (e2e/support/fixtures.ts): the same files run in both
// projects of playwright.config.ts.
// - simulated (pnpm e2e): the epic 2 simulation keeps the session, with the demonstration Admin, Operador, Configurador,
//   Aprovador and Auditor, and the epic 7 simulation answers every route with the engine of the history injected (D53):
//   the "Campanha de referência" and the "Campanha de referência — histórico" (campaign.ts), the catalog with
//   `campanha.pontuacoes`, the executions moved by `epic8.worker`, the reference files and the bell;
// - real (pnpm e2e:real, from CK8 on): the shell talks to the real backend, with a worker running beside it, the
//   `prepare-local` accounts and its workflows (B206 creates the history). What a test creates is removed at the end: the
//   copies of the workflows (a copy that was executed stays, recognizable by the " e2e " in its name).
// The object the tests get is the epic 7 one (`Epic7`), so the helpers of e2e/epic-7/support/screens.ts serve as they are.
import type { BrowserContext, Page } from '@playwright/test';
import { Epic2Simulation, type InitialAccount } from '../../epic-2/support/simulation';
import { deleteCreatedWorkflows } from '../../epic-5/support/created-workflows';
import { Epic7Simulation } from '../../epic-7/support/simulation';
import type { Epic7, Epic7Account } from '../../epic-7/support/fixtures';
import { expect, test as base, type LoginCredentials } from '../../support/fixtures';
import { CAMPAIGN_DEFINITION_6 } from '../../epic-6/support/campaign';
import { CAMPAIGN_WORKFLOW, HISTORY_CATALOG, HISTORY_DEFINITION, HISTORY_WORKFLOW, historyVariablesOf } from './campaign';
import { HISTORY_ENGINE } from './engine';
import { simulationNow } from '../../support/simulation-clock';

export { expect };

export type Epic8 = Epic7;
export type Epic8Account = Epic7Account;

/** The Admin's name: `prepare-local` creates "Admin Demonstração"; the simulation names it in the feminine. */
const ADMIN_NAME = { real: 'Admin Demonstração', simulated: 'Administradora Demonstração' } as const;

type Other = Exclude<Epic8Account, 'admin'>;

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

/** A new simulation of epic 8: the epic 7 one with the history engine, its catalog and the two workflows of the epic. */
function historySimulation(shellOrigin: string): Epic7Simulation {
  return new Epic7Simulation(shellOrigin, simulationNow, {
    engine: HISTORY_ENGINE,
    catalog: { datasets: HISTORY_CATALOG, variablesOf: historyVariablesOf },
    workflows: [
      { name: CAMPAIGN_WORKFLOW, objective: 'Pontos por item de nota fiscal: a campanha de referência dos épicos 5 a 9.', definition: CAMPAIGN_DEFINITION_6 },
      { name: HISTORY_WORKFLOW, objective: 'A campanha de referência com o histórico de pontuações do cliente (épico 8).', definition: HISTORY_DEFINITION },
    ],
  });
}

export const test = base.extend<{ epic8: Epic8 }>({
  // Without the 200 ms entrance animations of dialogs, selects and menus (the design system turns them off with
  // prefers-reduced-motion): Playwright waits for each element to be still before acting.
  reducedMotion: 'reduce',
  epic8: [
    // Depends on `api`: these routes are added after the epic 1 one and therefore answer before it.
    async ({ page, api, baseURL, browser }, use) => {
      const shellOrigin = new URL(baseURL ?? 'http://localhost:5173').origin;
      const simulated = api.mode === 'simulated';
      const accounts: InitialAccount[] = [
        { ...api.account('admin'), name: ADMIN_NAME.simulated, roles: { Demonstração: 'Admin' } },
        ...Object.values(SIMULATED).map(({ email, password, name, role }) => ({ email, password, name, roles: { Demonstração: role } })),
      ];
      const session = simulated ? new Epic2Simulation(accounts, shellOrigin) : null;
      const simulation = simulated ? historySimulation(shellOrigin) : null;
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
        worker: simulation?.worker ?? null,
        scheduler: simulation?.scheduler ?? null,
        calls: () => simulation?.calls ?? null,
        // The epic 8 flows create no schedule.
        trackSchedule: () => undefined,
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

      // Real mode removes the copies the test created; one that was executed stays (`409 workflow_has_executions`).
      if (!simulated) {
        const left: string[] = [];
        for (const each of pages) left.push(...(await deleteCreatedWorkflows(each)).filter((failure) => !failure.includes('409 workflow_has_executions')));
        if (left.length > 0) throw new Error(`Não foi possível apagar o que o teste criou: ${left.join('; ')}.`);
      }
      await Promise.all(contexts.map((context) => context.close()));

      const unexpected = [...(session?.unexpected ?? []), ...(simulation?.unexpected ?? [])];
      if (unexpected.length > 0) throw new Error(`O módulo chamou rotas fora da API simulada: ${unexpected.join(', ')}.`);
    },
    { auto: true },
  ],
});
