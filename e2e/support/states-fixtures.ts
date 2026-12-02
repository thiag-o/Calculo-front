// Fixture of the epic 9 end-to-end tests that run on the simulated API only, on top of the epic 1 one (e2e/support/fixtures.ts):
// the epic 2 simulation (`Epic2Simulation`) keeps the session, with the demonstration Admin, Operador and Auditor, and the states
// simulation (`StatesSimulation`) answers the catalog, the workflow, state, cascade and execution routes with the "Campanha de
// referência", the "— orçamento" and the "— teto por cliente" (states-simulation.ts). Real mode is not simulated here: the real
// flows of the epic are the ones of e2e/epic-9/ (F166).
import { Epic2Simulation, type InitialAccount } from '../epic-2/support/simulation';
import type { Schemas } from './contract';
import { expect, test as base, type LoginCredentials } from './fixtures';
import { StatesSimulation, type ReceivedCall } from './states-simulation';

export { expect };

/** The accounts of the flows: the Admin builds and adjusts, the Operador adjusts, the Configurador builds (without the Estados screen), the Auditor only reads. */
export type StatesAccount = 'admin' | 'operator' | 'configurator' | 'auditor';

export interface States {
  account(name: StatesAccount): LoginCredentials;
  /** What the shell sent to the routes of the simulation. */
  calls(): readonly ReceivedCall[];
  /** The definition saved in the draft of the workflow `name` (what the editor wrote). */
  saved(name: string): Schemas['WorkflowDefinition'] | undefined;
  /** The state `name` as the API has it now: its body, the values by key and the statement. */
  state(name: string): ReturnType<StatesSimulation['stateNamed']>;
}

const OTHERS: Record<Exclude<StatesAccount, 'admin'>, LoginCredentials & { name: string; role: string }> = {
  operator: { email: 'operador@demo.local', password: 'senha-simulada-operador', name: 'Operador Demonstração', role: 'Operador' },
  configurator: { email: 'configurador@demo.local', password: 'senha-simulada-configurador', name: 'Configurador Demonstração', role: 'Configurador' },
  auditor: { email: 'auditor@demo.local', password: 'senha-simulada-auditor', name: 'Auditor Demonstração', role: 'Auditor' },
};

export const test = base.extend<{ states: States }>({
  // Without the 200 ms entrance animations of dialogs, selects and menus (the design system turns them off with
  // prefers-reduced-motion): Playwright waits for each element to be still before acting.
  reducedMotion: 'reduce',
  states: [
    // Depends on `api`: these routes are added after the epic 1 one and therefore answer before it.
    async ({ page, api, baseURL }, use, testInfo) => {
      testInfo.skip(api.mode === 'real', 'Só no simulado: os fluxos reais do épico 9 são os de e2e/epic-9/ (F166).');
      const shellOrigin = new URL(baseURL ?? 'http://localhost:5173').origin;
      const accounts: InitialAccount[] = [
        { ...api.account('admin'), name: 'Administradora Demonstração', roles: { Demonstração: 'Admin' } },
        ...Object.values(OTHERS).map(({ email, password, name, role }) => ({ email, password, name, roles: { Demonstração: role } })),
      ];
      const session = new Epic2Simulation(accounts, shellOrigin);
      const simulation = new StatesSimulation(shellOrigin);
      await session.install(page);
      await simulation.install(page);

      await use({
        account: (name) => (name === 'admin' ? api.account('admin') : { email: OTHERS[name].email, password: OTHERS[name].password }),
        calls: () => simulation.calls,
        saved: (name) => simulation.savedDefinition(name),
        state: (name) => simulation.stateNamed(name),
      });

      const unexpected = [...session.unexpected, ...simulation.unexpected];
      if (unexpected.length > 0) throw new Error(`O módulo chamou rotas fora da API simulada: ${unexpected.join(', ')}.`);
    },
    { auto: true },
  ],
});
