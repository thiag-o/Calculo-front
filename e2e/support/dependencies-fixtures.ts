// Fixture of the epic 13 end-to-end test that runs on the simulated API only, on top of the epic 1 one (fixtures.ts): the epic 2
// simulation (`Epic2Simulation`) keeps the session of the demonstration Admin, and the dependencies simulation
// (`DependenciesSimulation`) answers the closing by note, its origin and their executions (dependencies-simulation.ts). Real mode is
// not simulated here: the real flows of the epic are the ones of e2e/epic-13/ (F252).
import { Epic2Simulation, type InitialAccount } from '../epic-2/support/simulation';
import { DependenciesSimulation } from './dependencies-simulation';
import { expect, test as base, type LoginCredentials } from './fixtures';

export { expect };

export interface Dependencies {
  account(): LoginCredentials;
  simulation: DependenciesSimulation;
}

export const test = base.extend<{ dependencies: Dependencies }>({
  // Without the entrance animations of dialogs, selects and menus: Playwright waits for each element to be still before acting.
  reducedMotion: 'reduce',
  dependencies: [
    // Depends on `api`: these routes are added after the epic 1 one and therefore answer before it.
    async ({ page, api, baseURL }, use, testInfo) => {
      testInfo.skip(api.mode === 'real', 'Só no simulado: os fluxos reais do épico 13 são os de e2e/epic-13/ (F252).');
      const shellOrigin = new URL(baseURL ?? 'http://localhost:5173').origin;
      const accounts: InitialAccount[] = [{ ...api.account('admin'), name: 'Administradora Demonstração', roles: { Demonstração: 'Admin' } }];
      const session = new Epic2Simulation(accounts, shellOrigin);
      const simulation = new DependenciesSimulation(shellOrigin);
      await session.install(page);
      await simulation.install(page);

      await use({ account: () => api.account('admin'), simulation });

      const unexpected = [...session.unexpected, ...simulation.unexpected];
      if (unexpected.length > 0) throw new Error(`O módulo chamou rotas fora da API simulada: ${unexpected.join(', ')}.`);
    },
    { auto: true },
  ],
});
