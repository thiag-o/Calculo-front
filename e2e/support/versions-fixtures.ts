// Fixture of the epic 10 end-to-end tests that run on the simulated API only, on top of the epic 1 one (e2e/support/fixtures.ts):
// the epic 2 simulation (`Epic2Simulation`) keeps the session, with the demonstration Admin, Aprovador, Configurador and Auditor,
// and the versions simulation (`VersionsSimulation`) answers the catalog, the workflow, the tests, the versions, the description,
// the configuration audit and the bell with the "Campanha de referência — versões" (versions-simulation.ts). Real mode is not
// simulated here: the real flows of the epic are the ones of e2e/epic-10/ (F182).
import { Epic2Simulation, type InitialAccount } from '../epic-2/support/simulation';
import type { Schemas } from './contract';
import { expect, test as base, type LoginCredentials } from './fixtures';
import { VersionsSimulation, type ReceivedCall } from './versions-simulation';

export { expect };

/** The accounts of the flows: the Admin builds and decides, the Aprovador reviews, the Configurador builds (without the decisions), the Auditor only reads. */
export type VersionsAccount = 'admin' | 'approver' | 'configurator' | 'auditor';

export interface Versions {
  account(name: VersionsAccount): LoginCredentials;
  /** What the shell sent to the routes of the simulation. */
  calls(): readonly ReceivedCall[];
  /** The definition saved in the draft of the workflow (what the editor wrote). */
  saved(): Schemas['WorkflowDefinition'];
  /** The versions as the API has them now, newest first. */
  versions(): Schemas['WorkflowVersion'][];
  /** The tests of the workflow as the API has them now. */
  tests(): Schemas['TestCase'][];
  /** The id of the workflow the flow created (a function from Componentizar) by its name. */
  workflowIdNamed(name: string): string;
  /** "Someone published a new version of the function": the next number, published at once with the multiplier of rule 4 changed. */
  publishFunctionVersion(workflowId: string, message: string, multiplier: string): number;
}

const OTHERS: Record<Exclude<VersionsAccount, 'admin'>, LoginCredentials & { name: string; role: string }> = {
  approver: { email: 'aprovador@demo.local', password: 'senha-simulada-aprovador', name: 'Aprovador Demonstração', role: 'Aprovador' },
  configurator: { email: 'configurador@demo.local', password: 'senha-simulada-configurador', name: 'Configurador Demonstração', role: 'Configurador' },
  auditor: { email: 'auditor@demo.local', password: 'senha-simulada-auditor', name: 'Auditor Demonstração', role: 'Auditor' },
};

export const test = base.extend<{ versions: Versions }>({
  // Without the 200 ms entrance animations of dialogs, selects and menus (the design system turns them off with
  // prefers-reduced-motion): Playwright waits for each element to be still before acting.
  reducedMotion: 'reduce',
  versions: [
    // Depends on `api`: these routes are added after the epic 1 one and therefore answer before it.
    async ({ page, api, baseURL }, use, testInfo) => {
      testInfo.skip(api.mode === 'real', 'Só no simulado: os fluxos reais do épico 10 são os de e2e/epic-10/ (F182).');
      const shellOrigin = new URL(baseURL ?? 'http://localhost:5173').origin;
      const accounts: InitialAccount[] = [
        { ...api.account('admin'), name: 'Administradora Demonstração', roles: { Demonstração: 'Admin' } },
        ...Object.values(OTHERS).map(({ email, password, name, role }) => ({ email, password, name, roles: { Demonstração: role } })),
      ];
      const session = new Epic2Simulation(accounts, shellOrigin);
      const simulation = new VersionsSimulation(shellOrigin);
      await session.install(page);
      await simulation.install(page);

      await use({
        account: (name) => (name === 'admin' ? api.account('admin') : { email: OTHERS[name].email, password: OTHERS[name].password }),
        calls: () => simulation.calls,
        saved: () => simulation.savedDefinition(),
        versions: () => simulation.versionList(),
        tests: () => simulation.testList(),
        workflowIdNamed: (name) => simulation.workflowIdNamed(name),
        publishFunctionVersion: (workflowId, message, multiplier) => simulation.publishFunctionVersionWithMultiplier(workflowId, message, multiplier),
      });

      const unexpected = [...session.unexpected, ...simulation.unexpected];
      if (unexpected.length > 0) throw new Error(`O módulo chamou rotas fora da API simulada: ${unexpected.join(', ')}.`);
    },
    { auto: true },
  ],
});
