// Fixture of the epic 13 end-to-end tests, on top of the epic 1 one (e2e/support/fixtures.ts): the same files run in both
// projects of playwright.config.ts.
// - simulated (pnpm e2e): the epic 2 simulation keeps the session, with the demonstration Admin, Operador, Configurador,
//   Aprovador and Auditor, and the dependencies simulation (e2e/support/dependencies-simulation.ts) answers the closing by note,
//   its origin, their versions and their executions; the "worker" moves when the test says so;
// - real (pnpm e2e:real, from CK13 on): the shell talks to the real backend, with a worker running beside it, the
//   `prepare-local` accounts and workflows; each spec works on its own pair of copies (support/pair.ts), and the worker runs
//   alone: the wait is checked by the state in the API and by the section Dependências.
import type { Page } from '@playwright/test';
import { Epic2Simulation, type InitialAccount } from '../../epic-2/support/simulation';
import { callApi } from '../../epic-2/support/screens';
import { signInForApi } from '../../epic-4/support/screens';
import { deleteCreatedWorkflows } from '../../epic-5/support/created-workflows';
import { setMultiplier, useApiAs } from '../../epic-10/support/screens';
import type { Schemas } from '../../support/contract';
import { DATASET_ID, DependenciesSimulation } from '../../support/dependencies-simulation';
import { publishSavedDraft } from '../../support/published-version';
import { V2_MULTIPLIER } from '../../support/versions-campaign';
import { expect, test as base, type E2EMode, type LoginCredentials } from '../../support/fixtures';
import { SIMULATED_PAIR, createRealPair, type Pair, type PairOptions } from './pair';

export { expect };
export type { Pair };

export type Epic13Account = 'admin' | 'operator' | 'configurator' | 'approver' | 'auditor';

export interface Epic13 {
  mode: E2EMode;
  account(name: Epic13Account): LoginCredentials;
  /** The simulation, or `null` in real mode (the steps that need it are of the simulated mode). */
  simulation: DependenciesSimulation | null;
  /** The pair of workflows of the flow (real mode: makes the copies as the Admin and signs out). */
  pair(options?: PairOptions): Promise<Pair>;
  /**
   * Simulated: takes the default away from the parameters of the draft of the closing, so that they are required without a
   * default, as in the closing of `prepare-local` (real mode: nothing to do).
   */
  requireParameters(): void;
  /**
   * A dataset in use by both workflows of the pair, and `release` to undo it. Simulated: the one of the simulation. Real: a
   * copy of "Campanha: notas" that only the drafts of this pair read, so the 20 usages the `409 dataset_in_use` lists are
   * not filled by the copies of other tests. The session must be of who edits the catalog and the workflows.
   */
  datasetInUse(page: Page, pair: Pair): Promise<{ id: string; release(): Promise<void> }>;
  /**
   * "Someone published the v2 of the origin": simulated, the hook of the simulation; real, the multiplier of rule 4 changed and
   * published by the Admin through the API (the page ends without a session).
   */
  publishOriginV2(page: Page, pair: Pair): Promise<void>;
  /** The executions of a workflow, newest first (the ids), for the checks of "nothing new ran". */
  executionsOf(page: Page, workflowId: string): Promise<string[]>;
  /** The origin of the API the shell calls (after the first sign-in). */
  apiOrigin(): string;
  /** The session of the screen: signs `to` in, leaving whoever was there. */
  enter(page: Page, to: Epic13Account): Promise<void>;
}

const ADMIN_NAME = 'Administradora Demonstração';

type Other = Exclude<Epic13Account, 'admin'>;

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

/** A copy that has a version or ran stays in the database, recognizable by the " e2e " in its name. */
const KEPT = ['409 workflow_has_versions', '409 workflow_has_executions', '409 workflow_has_usages', '409 workflow_in_use'];

function variable(name: string, defaultValue?: string): string {
  const value = process.env[name]?.trim() || defaultValue;
  if (!value) throw new Error(`Modo real: defina ${name} (credenciais do prepare-local do back, em ../backend/docs/ambientes.md).`);
  return value;
}

/** See `Epic13.datasetInUse` (real mode). */
async function ownDataset(page: Page, apiOrigin: string, pair: Pair): Promise<{ id: string; release(): Promise<void> }> {
  const call = async <T>(method: string, path: string, status: number, body?: unknown): Promise<T> => {
    const answer = await callApi(page, apiOrigin, method, path, body);
    expect(answer.status, `${method} ${path} (${String(answer.code)})`).toBe(status);
    return answer.body as T;
  };
  const list = await call<Schemas['DatasetList']>('GET', '/v1/datasets', 200);
  const original = list.items.find((item) => item.name === 'Campanha: notas');
  expect(original, 'o dataset Campanha: notas').toBeDefined();
  const { id: originalId, type, connection_id, schema_name, object_name, sql, excel_file_id, sheet } = original!;
  const source = type === 'table' ? { connection_id, schema_name, object_name } : type === 'sql' ? { connection_id, sql } : { excel_file_id, sheet };
  const { id } = await call<Schemas['Dataset']>('POST', '/v1/datasets', 201, { name: `Dataset em uso e2e ${Date.now()}`, type, ...source });

  // Only the drafts change: the published versions keep "Campanha: notas".
  const restores: (() => Promise<unknown>)[] = [];
  for (const workflow of [pair.originId, pair.closingId]) {
    const path = `/v1/workflows/${workflow}/draft`;
    const draft = await call<Schemas['Draft']>('GET', path, 200);
    const text = JSON.stringify(draft.definition);
    expect(text, 'o rascunho lê o dataset Campanha: notas').toContain(originalId);
    const definition = JSON.parse(text.split(originalId).join(id)) as Schemas['WorkflowDefinition'];
    const saved = await call<Schemas['Draft']>('PUT', path, 200, { revision: draft.revision, definition } satisfies Schemas['DraftUpdate']);
    restores.push(() => call('PUT', path, 200, { revision: saved.revision, definition: draft.definition } satisfies Schemas['DraftUpdate']));
  }
  return {
    id,
    async release() {
      for (const restore of restores) await restore();
      await call('DELETE', `/v1/datasets/${id}`, 204);
    },
  };
}

export const test = base.extend<{ epic13: Epic13 }>({
  // Without the entrance animations of dialogs, selects and menus: Playwright waits for each element to be still before acting.
  reducedMotion: 'reduce',
  epic13: [
    // Depends on `api`: these routes are added after the epic 1 one and therefore answer before it.
    async ({ page, api, baseURL }, use, testInfo) => {
      const shellOrigin = new URL(baseURL ?? 'http://localhost:5173').origin;
      const simulated = api.mode === 'simulated';
      const accounts: InitialAccount[] = [
        { ...api.account('admin'), name: ADMIN_NAME, roles: { Demonstração: 'Admin' } },
        ...Object.values(SIMULATED).map(({ email, password, name, role }) => ({ email, password, name, roles: { Demonstração: role } })),
      ];
      const session = simulated ? new Epic2Simulation(accounts, shellOrigin) : null;
      const simulation = simulated ? new DependenciesSimulation(shellOrigin) : null;
      await session?.install(page);
      await simulation?.install(page);

      // The origin of the API the shell calls: in simulated mode, learned at the first sign-in.
      let apiOrigin = api.apiUrl ? new URL(api.apiUrl).origin : '';
      let signedIn = false;
      const account = (name: Epic13Account): LoginCredentials => {
        if (name === 'admin') return api.account('admin');
        if (simulated) return { email: SIMULATED[name].email, password: SIMULATED[name].password };
        const names = REAL[name];
        return { email: variable(names.email, names.defaultEmail), password: variable(names.password) };
      };

      await use({
        mode: api.mode,
        account,
        simulation,
        async pair(options) {
          if (simulated) return SIMULATED_PAIR;
          apiOrigin = await signInForApi(page, account('admin'));
          const pair = await createRealPair(page, apiOrigin, `${Date.now()}-${testInfo.workerIndex}`, options);
          await callApi(page, apiOrigin, 'DELETE', '/v1/session');
          signedIn = false;
          return pair;
        },
        async publishOriginV2(current, pair) {
          if (simulation) {
            simulation.publishOriginV2();
            return;
          }
          apiOrigin = await signInForApi(current, account('admin'));
          await setMultiplier(current, apiOrigin, pair.originId, V2_MULTIPLIER);
          await publishSavedDraft(current, apiOrigin, pair.originId, 'Multiplicador de PE em 1,25');
          await callApi(current, apiOrigin, 'DELETE', '/v1/session');
          signedIn = false;
        },
        requireParameters() {
          if (!simulation) return;
          const definition = simulation.savedDefinition();
          definition.parameters = (definition.parameters ?? []).map((parameter) => ({ ...parameter, default: null }));
        },
        async datasetInUse(current, pair) {
          if (simulated) return { id: DATASET_ID, release: async () => {} };
          return ownDataset(current, apiOrigin, pair);
        },
        async executionsOf(current, id) {
          if (simulation) return simulation.runsOf(id).map((run) => run.id);
          const list = await callApi(current, apiOrigin, 'GET', `/v1/executions?workflow_id=${id}`);
          return (list.body as Schemas['ExecutionList']).items.map((item) => item.id);
        },
        apiOrigin: () => apiOrigin,
        async enter(current, to) {
          if (signedIn) await callApi(current, apiOrigin, 'DELETE', '/v1/session');
          apiOrigin = await signInForApi(current, account(to));
          signedIn = true;
        },
      });

      if (!simulated && api.apiUrl) {
        await useApiAs(page, apiOrigin, api.account('admin')).catch(() => undefined);
        const left = (await deleteCreatedWorkflows(page)).filter((failure) => !KEPT.some((kept) => failure.includes(kept)));
        if (left.length > 0) throw new Error(`Não foi possível apagar o que o teste criou: ${left.join('; ')}.`);
      }

      const unexpected = [...(session?.unexpected ?? []), ...(simulation?.unexpected ?? [])];
      if (unexpected.length > 0) throw new Error(`O módulo chamou rotas fora da API simulada: ${unexpected.join(', ')}.`);
    },
    { auto: true },
  ],
});
