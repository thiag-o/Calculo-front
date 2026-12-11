// Fixture of the epic 9 end-to-end tests, on top of the epic 1 one (e2e/support/fixtures.ts): the same files run in both
// projects of playwright.config.ts.
// - simulated (pnpm e2e): the epic 2 simulation keeps the session, with the demonstration Admin, Operador, Configurador,
//   Aprovador and Auditor, and the epic 7 simulation answers every route with the engine of the Estado block injected (D53)
//   and the state store as its `stateApplier` (D61): the "Campanha de referência", the "— orçamento" and the "— teto por
//   cliente" (campaign.ts), the catalog with `campanha.campanhas`, the executions moved by `epic9.worker` (the application of
//   the state included), the states, the statement, the adjustment and the cascade;
// - real (pnpm e2e:real, from CK9 on): the shell talks to the real backend, with a worker running beside it, the `prepare-local`
//   accounts and its workflows. What a test creates is removed at the end; a copy that was executed, or that has a state,
//   stays (`409 workflow_has_executions`, `409 workflow_has_states`), recognizable by the " e2e " in its name.
// The object the tests get is the epic 7 one (`Epic7`), so the helpers of e2e/epic-7/support/screens.ts serve as they are, plus
// `advance`, which moves one execution of the simulated worker to a status (two runs in parallel, the application on screen).
import type { BrowserContext, Page } from '@playwright/test';
import { Epic2Simulation, type InitialAccount } from '../../epic-2/support/simulation';
import { deleteCreatedWorkflows } from '../../epic-5/support/created-workflows';
import { CAMPAIGN_DEFINITION_6 } from '../../epic-6/support/campaign';
import { Epic7Simulation } from '../../epic-7/support/simulation';
import type { Epic7, Epic7Account } from '../../epic-7/support/fixtures';
import { expect, test as base, type LoginCredentials } from '../../support/fixtures';
import type { Schemas } from '../../support/contract';
import { BUDGET_WORKFLOW, CAMPAIGN_WORKFLOW, CAP_WORKFLOW, EPIC9_CATALOG, budgetDefinition, capDefinition, epic9VariablesOf } from './campaign';
import { stateEngine } from './engine';
import { StateStore } from './states';
import { simulationNow } from '../../support/simulation-clock';

export { expect };

export type Epic9Account = Epic7Account;

export interface Epic9 extends Epic7 {
  /**
   * Moves the simulated worker on the execution `id` until it gets to `status` (`applying_state`, `awaiting_state`…); real
   * mode: nothing (the backend's worker runs alone).
   */
  advance(id: string, status: Schemas['ExecutionStatus']): void;
}

/** The Admin's name: `prepare-local` creates "Admin Demonstração"; the simulation names it in the feminine. */
const ADMIN_NAME = { real: 'Admin Demonstração', simulated: 'Administradora Demonstração' } as const;

type Other = Exclude<Epic9Account, 'admin'>;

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

/** What a removal at the end may meet and leave: a copy that ran, or that has a state. */
const KEPT = ['409 workflow_has_executions', '409 workflow_has_states'];

function variable(name: string, defaultValue?: string): string {
  const value = process.env[name]?.trim() || defaultValue;
  if (!value) throw new Error(`Modo real: defina ${name} (credenciais do prepare-local do back, em ../backend/docs/ambientes.md).`);
  return value;
}

/** Signs the page's browser session in as the Admin (`POST /v1/session` from inside the page, replacing the cookies), for the cleanup. */
async function signInAsAdmin(page: Page, apiUrl: string, credentials: LoginCredentials): Promise<void> {
  const status = await page.evaluate(async ({ url, body }) => {
    const response = await fetch(`${url}/v1/session`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return response.status;
  }, { url: apiUrl, body: credentials });
  if (status !== 200 && status !== 201) throw new Error(`login do Admin na limpeza: ${status}`);
}

/** A new simulation of epic 9: the epic 7 one with the engine of the Estado block, its catalog, the three workflows and the store. */
function statesSimulation(shellOrigin: string, store: StateStore): Epic7Simulation {
  return new Epic7Simulation(shellOrigin, simulationNow, {
    engine: stateEngine(store),
    catalog: { datasets: EPIC9_CATALOG, variablesOf: epic9VariablesOf },
    workflows: [
      { name: CAMPAIGN_WORKFLOW, objective: 'Pontos por item de nota fiscal: a campanha de referência dos épicos 5 a 9.', definition: CAMPAIGN_DEFINITION_6 },
      { name: BUDGET_WORKFLOW, objective: 'A campanha de referência com um orçamento que se gasta a cada registro (épico 9).', definition: budgetDefinition() },
      { name: CAP_WORKFLOW, objective: 'A campanha de referência com um teto de pontos por cliente (épico 9).', definition: capDefinition() },
    ],
    stateApplier: store,
  });
}

export const test = base.extend<{ epic9: Epic9 }>({
  // Without the 200 ms entrance animations of dialogs, selects and menus (the design system turns them off with
  // prefers-reduced-motion): Playwright waits for each element to be still before acting.
  reducedMotion: 'reduce',
  epic9: [
    // Depends on `api`: these routes are added after the epic 1 one and therefore answer before it.
    async ({ page, api, baseURL, browser }, use) => {
      const shellOrigin = new URL(baseURL ?? 'http://localhost:5173').origin;
      const simulated = api.mode === 'simulated';
      const accounts: InitialAccount[] = [
        { ...api.account('admin'), name: ADMIN_NAME.simulated, roles: { Demonstração: 'Admin' } },
        ...Object.values(SIMULATED).map(({ email, password, name, role }) => ({ email, password, name, roles: { Demonstração: role } })),
      ];
      const session = simulated ? new Epic2Simulation(accounts, shellOrigin) : null;
      const store = simulated ? new StateStore() : null;
      const simulation = store ? statesSimulation(shellOrigin, store) : null;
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
        // The epic 9 flows create no schedule.
        trackSchedule: () => undefined,
        advance(id, status) {
          if (!simulation || !store) return;
          for (let guard = 0; guard < 100 && store.statusOf(id) !== status; guard += 1) simulation.worker.step(id);
          if (store.statusOf(id) !== status) throw new Error(`A execução ${id} não chegou a ${status} na simulação (está em ${String(store.statusOf(id))}).`);
        },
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
        // Only the Admin may delete a workflow: a test that ended as the Operador or the Auditor would get 403 no_permission.
        const admin = api.account('admin');
        for (const each of pages) {
          if (api.apiUrl && each.url().startsWith('http')) await signInAsAdmin(each, api.apiUrl, admin).catch(() => undefined);
          left.push(...(await deleteCreatedWorkflows(each)).filter((failure) => !KEPT.some((kept) => failure.includes(kept))));
        }
        if (left.length > 0) throw new Error(`Não foi possível apagar o que o teste criou: ${left.join('; ')}.`);
      }
      await Promise.all(contexts.map((context) => context.close()));

      const unexpected = [...(session?.unexpected ?? []), ...(simulation?.unexpected ?? [])];
      if (unexpected.length > 0) throw new Error(`O módulo chamou rotas fora da API simulada: ${unexpected.join(', ')}.`);
    },
    { auto: true },
  ],
});
