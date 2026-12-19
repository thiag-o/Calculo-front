// Fixture of the epic 12 end-to-end tests, on top of the epic 1 one (e2e/support/fixtures.ts): the same files run in both
// projects of playwright.config.ts.
// - simulated (pnpm e2e): the epic 2 simulation keeps the session, with the demonstration Admin, Operador, Configurador,
//   Aprovador and Auditor, and the versions simulation (e2e/support/versions-simulation.ts) answers the rest: the "Campanha de
//   referência — versões" (it stands for the "— para componentizar": the same group "Pontuação", with its v1 published), the
//   componentization, the components, their interface and "Usado em", the nested trace, the versions and their decisions;
//   "someone published the v2 of the function" is the hook `publishFunctionVersion` (a test only: in real mode the v2 is
//   published through the API by the helper of the epic 10);
// - real (pnpm e2e:real, from CK12 on): the shell talks to the real backend, with a worker and the scheduler beside it, the
//   `prepare-local` accounts and its workflows. Every flow works on copies made by the test: a copy of the "— para
//   componentizar" to componentize, and a copy of the function "Pontuação da campanha" with a copy of the "— componente"
//   pointing to it to publish the v2 (so the order of the specs does not matter and the workflows of `prepare-local` stay as
//   they were). A copy that has a version is never deleted (`409 workflow_has_versions`) and stays, recognizable by the " e2e "
//   in its name.
import type { BrowserContext, Page } from '@playwright/test';
import { Epic2Simulation, type InitialAccount } from '../../epic-2/support/simulation';
import { deleteCreatedWorkflows } from '../../epic-5/support/created-workflows';
import { useApiAs } from '../../epic-10/support/screens';
import { expect, test as base, type E2EMode, type LoginCredentials } from '../../support/fixtures';
import { simulationNow } from '../../support/simulation-clock';
import { VersionsSimulation } from '../../support/versions-simulation';

export { expect };

/** The accounts of the flows (global plan, epic 12): the Configurador builds, the Aprovador approves, the others read. */
export type Epic12Account = 'admin' | 'operator' | 'configurator' | 'approver' | 'auditor';

export interface Epic12 {
  mode: E2EMode;
  account(name: Epic12Account): LoginCredentials;
  /** The name the account shows in the account menu and in the lists: the one `prepare-local` creates, or the simulation's. */
  accountName(name: Epic12Account): string;
  /** A page in a new browser context (no cookies of the test page), with the same simulated API: another person at the same time. */
  newPage(): Promise<Page>;
  /**
   * Simulated mode only (`null` in real mode): "someone published a new version of the function", the next number, published at
   * once with the multiplier of rule 4 changed. The real flows publish through `publishSavedDraft` (epic 10).
   */
  publishFunctionVersion: ((workflowId: string, message: string, multiplier: string) => number) | null;
  /** Simulated mode only: what the shell sent to the routes of the simulation (the calls of the flow). */
  calls(): readonly { method: string; path: string; body?: unknown }[];
  /** Simulated mode only: the id of the workflow the flow created (a function from Componentizar or Novo workflow) by its name. */
  workflowIdNamed(name: string): string | null;
}

/** The Admin's name: `prepare-local` creates "Admin Demonstração"; the simulation names it in the feminine. */
const ADMIN_NAME = { real: 'Admin Demonstração', simulated: 'Administradora Demonstração' } as const;

type Other = Exclude<Epic12Account, 'admin'>;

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

/** What a removal at the end may meet and leave: a copy or a function with a version, or that ran. */
const KEPT = ['409 workflow_has_versions', '409 workflow_has_executions', '409 workflow_in_use', '409 workflow_has_usages'];

export const test = base.extend<{ epic12: Epic12 }>({
  // Without the 200 ms entrance animations of dialogs, selects and menus (the design system turns them off with
  // prefers-reduced-motion): Playwright waits for each element to be still before acting.
  reducedMotion: 'reduce',
  epic12: [
    // Depends on `api`: these routes are added after the epic 1 one and therefore answer before it.
    async ({ page, api, baseURL, browser }, use) => {
      const shellOrigin = new URL(baseURL ?? 'http://localhost:5173').origin;
      const simulated = api.mode === 'simulated';
      const accounts: InitialAccount[] = [
        { ...api.account('admin'), name: ADMIN_NAME.simulated, roles: { Demonstração: 'Admin' } },
        ...Object.values(SIMULATED).map(({ email, password, name, role }) => ({ email, password, name, roles: { Demonstração: role } })),
      ];
      const session = simulated ? new Epic2Simulation(accounts, shellOrigin) : null;
      const simulation = simulated ? new VersionsSimulation(shellOrigin, simulationNow) : null;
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
        publishFunctionVersion: simulation
          ? (workflowId, message, multiplier) => simulation.publishFunctionVersionWithMultiplier(workflowId, message, multiplier)
          : null,
        calls: () => simulation?.calls ?? [],
        workflowIdNamed: (name) => (simulation ? simulation.workflowIdNamed(name) : null),
      });

      try {
        if (!simulated) {
          // The removal is the Admin's (the page may end with another role); what has a version or a use stays, with " e2e " in its name.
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

      const unexpected = [...(session?.unexpected ?? []), ...(simulation?.unexpected ?? [])];
      if (unexpected.length > 0) throw new Error(`O módulo chamou rotas fora da API simulada: ${unexpected.join(', ')}.`);
    },
    { auto: true },
  ],
});
