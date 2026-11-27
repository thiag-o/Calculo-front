// Fixture of the epic 8 end-to-end tests that run on the simulated API only, on top of the epic 1 one (e2e/support/fixtures.ts):
// the epic 2 simulation (`Epic2Simulation`) keeps the session, with the demonstration Admin, Aprovador and Auditor, and the history
// simulation (`HistorySimulation`) answers the catalog and the workflow routes with the "Campanha de referência" and the
// "Campanha de referência — histórico" (history-simulation.ts). Real mode is not simulated here: the real flows of the epic
// are the ones of e2e/epic-8/ (F150).
import { Epic2Simulation, type InitialAccount } from '../epic-2/support/simulation';
import { expect, test as base, type LoginCredentials } from './fixtures';
import { HistorySimulation, type ReceivedCall } from './history-simulation';
import type { Schemas } from './contract';

export { expect };

/** The accounts of the flows: the Admin builds, the Auditor only reads. */
export type HistoryAccount = 'admin' | 'auditor';

export interface History {
  account(name: HistoryAccount): LoginCredentials;
  /** What the shell sent to the workflow and catalog routes. */
  calls(): readonly ReceivedCall[];
  /** The definition saved in the draft of the workflow `name` (what the editor wrote). */
  saved(name: string): Schemas['WorkflowDefinition'] | undefined;
}

const AUDITOR: LoginCredentials & { name: string } = { email: 'auditor@demo.local', password: 'senha-simulada-auditor', name: 'Auditor Demonstração' };

export const test = base.extend<{ history: History }>({
  // Without the 200 ms entrance animations of dialogs, selects and menus (the design system turns them off with
  // prefers-reduced-motion): Playwright waits for each element to be still before acting.
  reducedMotion: 'reduce',
  history: [
    // Depends on `api`: these routes are added after the epic 1 one and therefore answer before it.
    async ({ page, api, baseURL }, use, testInfo) => {
      testInfo.skip(api.mode === 'real', 'Só no simulado: os fluxos reais do épico 8 são os de e2e/epic-8/ (F150).');
      const shellOrigin = new URL(baseURL ?? 'http://localhost:5173').origin;
      const accounts: InitialAccount[] = [
        { ...api.account('admin'), name: 'Administradora Demonstração', roles: { Demonstração: 'Admin' } },
        { email: AUDITOR.email, password: AUDITOR.password, name: AUDITOR.name, roles: { Demonstração: 'Auditor' } },
      ];
      const session = new Epic2Simulation(accounts, shellOrigin);
      const history = new HistorySimulation(shellOrigin);
      await session.install(page);
      await history.install(page);

      await use({
        account: (name) => (name === 'admin' ? api.account('admin') : { email: AUDITOR.email, password: AUDITOR.password }),
        calls: () => history.calls,
        saved: (name) => history.savedDefinition(name),
      });

      const unexpected = [...session.unexpected, ...history.unexpected];
      if (unexpected.length > 0) throw new Error(`O módulo chamou rotas fora da API simulada: ${unexpected.join(', ')}.`);
    },
    { auto: true },
  ],
});
