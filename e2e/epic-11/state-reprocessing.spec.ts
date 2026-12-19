// Epic 11 · roteiro 14 (global plan): the reprocessing of a batch that applied an Estado corrects forward. The band of the
// confirmation says "O estado não muda. Depois de confirmar, o Fluxo propõe um ajuste."; after **Confirmar entrega** the state
// keeps its value and the panel shows what the reprocessing changed in it, with the cascade simulated from the reprocessing;
// **Ver proposta** opens the cascade with the proposed value and **Ajustar valor** writes the line "Ajuste pela cascata" in the
// statement. Simulated mode: the budget of the states simulation (e2e/support/states-simulation.ts) and its batch of February
// 2026; real mode: a copy of the "— orçamento" with a new state fixed at 2.500,00, its batch on the v1 and the v2 published
// (e2e/epic-11/support/screens.ts).
//
// The cap per client (F227, the keyed state): reprocess a batch of the cap, **Simular cascata** of a changed key starts the cascade
// from the reprocessing itself (no `before_value`, it comes from the statement) and opens it; **Ajustar valor** adjusts the key
// with its version, and the key that had no value yet is born with version 0 and the id of the simulation. **Simular de novo**
// starts from the reprocessing too. Both modes. Simulated mode: the cap of the states simulation, with fixed numbers. Real mode
// (D215): a copy of the "— teto por cliente" with a new keyed state whose v1 fails for one client (a division by zero in the points
// of the client 8, so its key never gets a value), then a v2 (the multiplier of PE at 1.25 and the points without the division)
// and the reprocessing of the v1 batch: the keys with a value change and the one of the client 8 is born. The values the screen
// shows (current, by the simulation, difference, version) are read from the API in the test, never fixed.
import type { Page } from '@playwright/test';
import { callApi, suffix } from '../epic-2/support/screens';
import { signInForApi } from '../epic-4/support/screens';
import { trackCreatedWorkflow } from '../epic-5/support/created-workflows';
import { workflowId } from '../epic-6/support/screens';
import { BUDGET_STATE, CAP_WORKFLOW, capState, pointingTo, withErrorLimit } from '../epic-9/support/campaign';
import { adjustDialog, cascadeResult, currentValueBox, openState, sendAdjustment, statementTable, submitAdjustment, valueRow } from '../epic-9/support/screens';
import { signInAfterApi, type VersionsCopy } from '../epic-10/support/screens';
import { EXAMPLES, type Schemas } from '../support/contract';
import { publishFirstVersion, publishSavedDraft } from '../support/published-version';
import { signIn } from '../support/screens';
import { CAP_EXECUTION_ID } from '../support/states-simulation';
import { V2_MESSAGE, V2_MULTIPLIER, withMultiplier } from '../support/versions-campaign';
import { expect, test, type Epic11 } from './support/fixtures';
import {
  awaitingBand,
  budgetCopyWithReprocessableBatch,
  confirmDelivery,
  executionPanel,
  openExecution,
  panelStatus,
  reprocessButton,
  reprocessDialog,
  runBatchThroughApi,
} from './support/screens';

test.use({ world: 'states' });

/** A number of the API ("548.10") as the screen writes it ("548,10"). */
const brazilian = (value: string) => Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const CAP_STATE = EXAMPLES.StateCap.name;

const STATE_NOTICE = 'O estado não muda. Depois de confirmar, o Fluxo propõe um ajuste.';

test('reprocessar com Estado: a nota, o estado intacto, a proposta da cascata e o Ajustar valor', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 600_000 : 240_000);
  const real = epic11.mode === 'real';
  const prepared = real ? await budgetCopyWithReprocessableBatch(page, epic11, `Campanha orçamento reprocessar e2e ${suffix()}`, `Orçamento reprocessar e2e ${suffix()}`) : null;
  const workflow = prepared?.copy.name ?? EXAMPLES.ExecutionBudgetCampaign.workflow_name;
  const originId = prepared?.origin.id ?? EXAMPLES.ExecutionBudgetCampaign.id;
  const stateName = prepared?.state.name ?? BUDGET_STATE;
  if (prepared) await signInAfterApi(page, epic11, prepared.copy.apiOrigin, 'operator');
  else await signIn(page, epic11.account('operator'));

  await openState(page, stateName);
  const before = await currentValue(page);

  await test.step('Reprocessar: a faixa avisa que o estado não muda', async () => {
    const panel = await openExecution(page, originId, workflow);
    await reprocessButton(panel).click();
    await reprocessButton(reprocessDialog(page)).click();
    await expect(awaitingBand(page)).toBeVisible({ timeout: real ? 120_000 : 5_000 });
    await expect(page.getByText(STATE_NOTICE)).toBeVisible();
  });

  await test.step('Confirmar entrega: o painel mostra o que mudou no estado e a proposta da cascata', async () => {
    await confirmDelivery(page);
    await expect(panelStatus(executionPanel(page, workflow))).toHaveText('Com erros', { timeout: real ? 120_000 : 20_000 });
    const changes = page.getByRole('list', { name: 'O que o reprocessamento mudou no estado', exact: true });
    await expect(changes).toContainText(stateName);
  });

  await test.step('o estado continua com o mesmo valor', async () => {
    const panelUrl = page.url();
    await openState(page, stateName);
    expect(await currentValue(page)).toBe(before);
    await page.goto(panelUrl);
    const changes = page.getByRole('list', { name: 'O que o reprocessamento mudou no estado', exact: true });
    await changes.getByRole('button', { name: `Ver proposta de ${stateName}`, exact: true }).click({ timeout: real ? 120_000 : 20_000 });
  });

  await test.step('Ver proposta abre a cascata com o valor proposto; Ajustar valor escreve o Ajuste pela cascata', async () => {
    await expect(page.getByRole('heading', { level: 1, name: 'Simulação de cascata', exact: true })).toBeVisible();
    await expect(cascadeResult(page)).toContainText('pela simulação', { timeout: real ? 120_000 : 15_000 });
    // Simulated mode: the screen writes "pela simulação" with the final simulated value, read here from the contract's example
    // (the real value is the back's to calculate).
    if (!real) await expect(cascadeResult(page)).toContainText(`pela simulação ${brazilian(EXAMPLES.CascadeSimulationReprocessing.simulated_final)}`);
    await cascadeResult(page).getByRole('button', { name: 'Ajustar valor', exact: true }).click();
    await expect(adjustDialog(page).getByRole('textbox', { name: 'Motivo', exact: true })).toHaveValue(/^Correção pela simulação de cascata de \d{2}\/\d{2}\/\d{4}\.$/);
    const response = await submitAdjustment(page);
    expect(response.status(), 'ajustar o valor pela proposta').toBe(201);
    // The adjustment goes back to the state, with the line in the statement.
    await expect(page.getByRole('heading', { level: 1, name: stateName, exact: true })).toBeVisible();
    await expect(statementTable(page)).toContainText('Ajuste pela cascata');
  });
});

/** The text of the box "Valor atual" of the state on screen (the value and its version). */
async function currentValue(page: Page): Promise<string> {
  const box = currentValueBox(page);
  await expect(box).toBeVisible();
  return (await box.innerText()).replace(/\s+/g, ' ').trim();
}

/** The cascades the section **Estado** starts: `POST /v1/states/{id}/cascade-simulations`. */
const isCascadeStart = (request: { method(): string; url(): string }) => request.method() === 'POST' && /\/v1\/states\/[^/]+\/cascade-simulations$/.test(new URL(request.url()).pathname);

type Definition = Schemas['WorkflowDefinition'];
type Simulation = Schemas['CascadeSimulation'];

/** The client the real v1 fails for (its points divide by zero): its key has no value until the reprocessing. */
const FAILING_CLIENT = 8;
const POINTS_NODE = 'calc_pontos';
/** `0 * (1 / 0)` only for the failing client: any other client keeps the points of the campaign. */
const FAILING_POINTS = `MÍN(ARRED(pontos_base * multiplicador, 2), teto_pontos_item) + 0 * (1 / (cliente_id - ${String(FAILING_CLIENT)}))`;
const PASSING_POINTS = 'MÍN(ARRED(pontos_base * multiplicador, 2), teto_pontos_item)';
/** The error limit of the real copy: the failing client's records and the 2 of the campaign must not abort the batch. */
const CAP_ERROR_LIMIT_PERCENT = '50';

/** The definition with the formula of the points of the campaign (inside the group "Pontuação") replaced. */
function withPointsFormula(definition: Definition, expression: string): Definition {
  const changed = structuredClone(definition);
  const visit = (nodes: Definition['root']['nodes']): boolean => {
    for (const node of nodes) {
      if (node.type === 'calculation' && node.id === POINTS_NODE) {
        node.expression = expression;
        return true;
      }
      if (node.type === 'group' && visit(node.nodes)) return true;
    }
    return false;
  };
  if (!visit(changed.root.nodes)) throw new Error(`A definição não tem o bloco ${POINTS_NODE}.`);
  return changed;
}

/** What the scenario of a test works on: the workflow and state names on screen, and where the keys come from. */
interface CapScenario {
  workflow: string;
  stateName: string;
  /** Real mode only: the API and the state the copy made. */
  real: { apiOrigin: string; stateId: string } | null;
  reprocessingId: string;
  /** The key that has a value (changed by the reprocessing) and the one that has none yet (born by it). */
  clientWithValue: string;
  clientWithout: string;
}

/**
 * Real mode: a copy of the "— teto por cliente" with a new keyed state `stateName`, made by the Admin through the API (as the
 * budget copy): the v1 fails for the client 8 and ends with errors; the v2 has the multiplier of PE at 1.25 and no longer fails.
 * A copy with a version is never deleted (`409 workflow_has_versions`), so it stays, with " e2e " in its name.
 */
async function capCopyWithReprocessableBatch(page: Page, epic11: Epic11, name: string, stateName: string): Promise<{ copy: VersionsCopy; state: Schemas['State']; origin: Schemas['Execution'] }> {
  expect(name, 'o nome da cópia leva " e2e " para ser reconhecida').toContain(' e2e ');
  const apiOrigin = await signInForApi(page, epic11.account('admin'));
  const sourceId = await workflowId(page, apiOrigin, CAP_WORKFLOW);
  const draft = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${sourceId}/draft`);
  expect(draft.status, `ler o rascunho de ${CAP_WORKFLOW}`).toBe(200);
  const created = await callApi(page, apiOrigin, 'POST', '/v1/workflows', { name, kind: 'batch' } satisfies Schemas['NewWorkflow']);
  expect(created.status, `criar o workflow pela API (${String(created.code)})`).toBe(201);
  const workflow = created.body as Schemas['Workflow'];
  // Tracked at once: removed at the end if nothing kept it (with a version or a state it stays, as the fixture accepts).
  trackCreatedWorkflow(page, apiOrigin, workflow.id);
  const made = await callApi(page, apiOrigin, 'POST', `/v1/workflows/${workflow.id}/states`, capState(stateName));
  expect(made.status, `criar o estado ${stateName} pela API (${String(made.code)})`).toBe(201);
  const state = made.body as Schemas['State'];
  const v1 = withPointsFormula(withErrorLimit(CAP_ERROR_LIMIT_PERCENT)(pointingTo(state.id)((draft.body as Schemas['Draft']).definition)), FAILING_POINTS);
  const saved = await callApi(page, apiOrigin, 'PUT', `/v1/workflows/${workflow.id}/draft`, { revision: workflow.draft.revision, definition: v1 } satisfies Schemas['DraftUpdate']);
  expect(saved.status, `gravar o rascunho da v1 pela API (${String(saved.code)})`).toBe(200);
  await publishFirstVersion(page, apiOrigin, workflow.id);
  const origin = await runBatchThroughApi(page, apiOrigin, workflow.id, 1);
  expect(origin.status, 'o lote da v1 termina com erros (o cliente que falha)').toBe('completed_with_errors');

  const next = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${workflow.id}/draft`);
  const current = next.body as Schemas['Draft'];
  const v2 = withMultiplier(withPointsFormula(current.definition, PASSING_POINTS), V2_MULTIPLIER);
  const savedV2 = await callApi(page, apiOrigin, 'PUT', `/v1/workflows/${workflow.id}/draft`, { revision: current.revision, definition: v2 } satisfies Schemas['DraftUpdate']);
  expect(savedV2.status, `gravar o rascunho da v2 pela API (${String(savedV2.code)})`).toBe(200);
  await publishSavedDraft(page, apiOrigin, workflow.id, V2_MESSAGE);
  return { copy: { apiOrigin, id: workflow.id, name }, state, origin };
}

/** The keys of the state that have a value now, through the API. */
async function keysWithValue(page: Page, apiOrigin: string, stateId: string): Promise<string[]> {
  const read = await callApi(page, apiOrigin, 'GET', `/v1/states/${stateId}/values`);
  expect(read.status, 'ler os valores do estado').toBe(200);
  return (read.body as Schemas['StateValueList']).items.map((item) => item.key?.cliente_id ?? '');
}

/** The keys the reprocessing says changed in the state (`state_reprocessing`), through the API. */
async function changedKeys(page: Page, apiOrigin: string, reprocessingId: string): Promise<string[]> {
  const read = await callApi(page, apiOrigin, 'GET', `/v1/executions/${reprocessingId}`);
  expect(read.status, 'ler o reprocessamento').toBe(200);
  const states = (read.body as Schemas['Execution']).state_reprocessing?.states ?? [];
  return states.flatMap((item) => item.keys_changed ?? []).map((entry) => entry.key.cliente_id ?? '');
}

/**
 * The Operador reprocesses the batch of the cap per client and confirms; ends on the panel of the reprocessing, with the list of the
 * keys that changed. Simulated mode: the batch of the states simulation. Real mode: the copy `capCopyWithReprocessableBatch`.
 */
async function reprocessTheCap(page: Page, epic11: Epic11): Promise<CapScenario> {
  const real = epic11.mode === 'real';
  const wait = real ? { timeout: 120_000 } : {};
  const prepared = real ? await capCopyWithReprocessableBatch(page, epic11, `Campanha teto reprocessar e2e ${suffix()}`, `Teto reprocessar e2e ${suffix()}`) : null;
  const workflow = prepared?.copy.name ?? CAP_WORKFLOW;
  const stateName = prepared?.state.name ?? CAP_STATE;
  if (prepared) await signInAfterApi(page, epic11, prepared.copy.apiOrigin, 'operator');
  else await signIn(page, epic11.account('operator'));
  const panel = await openExecution(page, prepared?.origin.id ?? CAP_EXECUTION_ID, workflow);
  await reprocessButton(panel).click();
  await reprocessButton(reprocessDialog(page)).click();
  await expect(awaitingBand(page)).toBeVisible(wait);
  const reprocessingId = /\/executions\/([0-9a-f-]{36})/.exec(page.url())?.[1];
  expect(reprocessingId, 'o painel do reprocessamento tem o id na URL').toBeDefined();
  await confirmDelivery(page);
  await expect(panelStatus(executionPanel(page, workflow))).toHaveText('Com erros', wait);
  const keys = page.getByRole('list', { name: `Chaves que mudaram em ${stateName}`, exact: true });
  await expect(keys).toBeVisible(wait);
  if (!prepared) return { workflow, stateName, real: null, reprocessingId: reprocessingId!, clientWithValue: '2', clientWithout: '9' };

  // Real mode: the key that has a value and the one born by the reprocessing, from what the API says.
  const apiOrigin = prepared.copy.apiOrigin;
  const [changed, withValue] = [await changedKeys(page, apiOrigin, reprocessingId!), await keysWithValue(page, apiOrigin, prepared.state.id)];
  const clientWithValue = changed.find((client) => withValue.includes(client));
  const clientWithout = changed.find((client) => !withValue.includes(client));
  expect(clientWithValue, `uma chave que mudou e já tem valor (mudaram: ${changed.join(', ')})`).toBeDefined();
  expect(clientWithout, `uma chave que mudou e ainda não tem valor (mudaram: ${changed.join(', ')})`).toBe(String(FAILING_CLIENT));
  return { workflow, stateName, real: { apiOrigin, stateId: prepared.state.id }, reprocessingId: reprocessingId!, clientWithValue: clientWithValue!, clientWithout: clientWithout! };
}

/** **Simular cascata** of a key in the section **Estado**; returns the body the screen sent and waits for the simulation. */
async function simulateKey(page: Page, scenario: CapScenario, client: string): Promise<{ id: string; body: unknown }> {
  const keys = page.getByRole('list', { name: `Chaves que mudaram em ${scenario.stateName}`, exact: true });
  const [request] = await Promise.all([
    page.waitForRequest(isCascadeStart),
    keys.getByRole('button', { name: `Simular cascata da chave cliente_id ${client}`, exact: true }).click(),
  ]);
  const response = await request.response();
  await expect(page.getByRole('heading', { level: 1, name: 'Simulação de cascata', exact: true })).toBeVisible();
  return { id: ((await response!.json()) as Schemas['CascadeSimulation']).id, body: request.postDataJSON() };
}

/** What the screen of a simulation shows and sends: the numbers of the test. */
interface Expected {
  /** "Valor atual 30,74 · pela simulação 18,24 · diferença -12,50" */
  summary: string;
  /** "Chave 2 · Valor atual 30,74 · versão 7" */
  dialog: string;
  version: number;
  /** The proposed value as the API writes it ("18.24"). */
  proposed: string;
}

/** The numbers of the simulation `id` read from the API (real mode), once it is done. */
async function expectedFromApi(page: Page, scenario: CapScenario, id: string, client: string): Promise<Expected> {
  let simulation: Simulation | null = null;
  await expect
    .poll(
      async () => {
        const read = await callApi(page, scenario.real!.apiOrigin, 'GET', `/v1/cascade-simulations/${id}`);
        simulation = read.status === 200 ? (read.body as Simulation) : null;
        return simulation?.status ?? 'unread';
      },
      { message: `a simulação ${id} terminar`, timeout: 120_000, intervals: [500, 1_000, 2_000] },
    )
    .toBe('completed');
  const done = simulation!;
  const current = brazilian(String(done.base.value));
  const final = brazilian(String(done.simulated_final));
  const delta = Number(done.proposed_adjustment?.delta ?? '0');
  const difference = `${delta > 0 ? '+' : ''}${brazilian(String(delta))}`;
  return {
    summary: `Valor atual ${current} · pela simulação ${final} · diferença ${difference}`,
    dialog: `Chave ${client} · Valor atual ${current} · versão ${String(done.base.version)}`,
    version: done.base.version,
    proposed: String(done.proposed_adjustment?.value),
  };
}

const SIMULATED_WITH_VALUE: Expected = { summary: 'Valor atual 30,74 · pela simulação 18,24 · diferença -12,50', dialog: 'Chave 2 · Valor atual 30,74 · versão 7', version: 7, proposed: '18.24' };
// The base is the initial value of the state (200,00), version 0: the key has no value yet.
const SIMULATED_WITHOUT_VALUE: Expected = { summary: 'Valor atual 200,00 · pela simulação 187,50 · diferença -12,50', dialog: 'Chave 9 · Valor atual 200,00 · versão 0', version: 0, proposed: '187.50' };

test('teto por cliente: a chave com valor simula a cascata do reprocessamento e ajusta com a versão dela', async ({ page, epic11 }) => {
  if (epic11.mode === 'real') test.setTimeout(600_000);
  const scenario = await reprocessTheCap(page, epic11);
  const client = scenario.clientWithValue;

  const started = await simulateKey(page, scenario, client);
  // From the reprocessing itself, with no value before: it comes from the statement.
  expect(started.body).toEqual({ from_execution_id: scenario.reprocessingId, key: { cliente_id: client } });
  const expected = scenario.real ? await expectedFromApi(page, scenario, started.id, client) : SIMULATED_WITH_VALUE;
  await expect(cascadeResult(page)).toContainText(expected.summary);

  await cascadeResult(page).getByRole('button', { name: 'Ajustar valor', exact: true }).click();
  await expect(adjustDialog(page)).toContainText(expected.dialog);
  const response = await submitAdjustment(page);
  expect(response.status(), `ajustar a chave ${client} pela proposta`).toBe(201);
  expect(response.request().postDataJSON()).toMatchObject({ key: { cliente_id: client }, expected_version: expected.version, value: expected.proposed, cascade_simulation_id: started.id });
  await expect(page.getByRole('heading', { level: 1, name: scenario.stateName, exact: true })).toBeVisible();
  await expect(valueRow(page, client)).toContainText(brazilian(expected.proposed));
});

test('teto por cliente: a chave que ainda não tem valor mostra a proposta e o Ajustar valor a faz nascer, com versão 0', async ({ page, epic11 }) => {
  if (epic11.mode === 'real') test.setTimeout(600_000);
  const scenario = await reprocessTheCap(page, epic11);
  const client = scenario.clientWithout;
  const keysBefore = scenario.real ? (await keysWithValue(page, scenario.real.apiOrigin, scenario.real.stateId)).length : 8;

  const started = await simulateKey(page, scenario, client);
  expect(started.body).toEqual({ from_execution_id: scenario.reprocessingId, key: { cliente_id: client } });
  const expected = scenario.real ? await expectedFromApi(page, scenario, started.id, client) : SIMULATED_WITHOUT_VALUE;
  expect(expected.version, 'a chave não tem valor: a base é a versão 0').toBe(0);
  await expect(cascadeResult(page)).toContainText(expected.summary);

  await cascadeResult(page).getByRole('button', { name: 'Ajustar valor', exact: true }).click();
  await expect(adjustDialog(page)).toContainText(expected.dialog);
  const response = await submitAdjustment(page);
  expect(response.status(), 'ajustar a chave que ainda não tem valor').toBe(201);
  expect(response.request().postDataJSON()).toMatchObject({ key: { cliente_id: client }, expected_version: 0, value: expected.proposed, cascade_simulation_id: started.id });

  // The key is born (versions 1 and 2) and shows in the list of the state.
  await expect(page.getByRole('heading', { level: 1, name: scenario.stateName, exact: true })).toBeVisible();
  await expect(currentValueBox(page)).toContainText(`${String(keysBefore + 1)} chaves`);
  await expect(valueRow(page, client)).toContainText(brazilian(expected.proposed));
});

test('teto por cliente: depois que o estado muda, Simular de novo parte do reprocessamento, sem o valor de antes', async ({ page, epic11 }) => {
  if (epic11.mode === 'real') test.setTimeout(600_000);
  const scenario = await reprocessTheCap(page, epic11);
  const client = scenario.clientWithValue;
  await simulateKey(page, scenario, client);
  const cascadeUrl = page.url();

  // Someone adjusts the key by hand: the version of the key is no longer the one the simulation started from.
  await page.getByRole('button', { name: 'Voltar para o estado', exact: true }).click();
  await valueRow(page, client).getByRole('button', { name: `Ajustar valor da chave ${client}`, exact: true }).click();
  expect((await sendAdjustment(page, '50,00', `Bônus de atendimento ao cliente ${client}`)).status()).toBe(201);
  await expect(valueRow(page, client)).toContainText('50,00');

  await page.goto(cascadeUrl);
  // The reloaded simulation answers "pending" once, then done on the next poll (2 s).
  await expect(cascadeResult(page)).toContainText('O estado mudou depois desta simulação. Simule de novo para ajustar.', { timeout: 30_000 });
  const [request] = await Promise.all([
    page.waitForRequest(isCascadeStart),
    cascadeResult(page).getByRole('button', { name: 'Simular de novo', exact: true }).click(),
  ]);
  // From the reprocessing, not from the batch it came from (that would redo the account with the old version), and with no value before.
  expect(request.postDataJSON()).toEqual({ from_execution_id: scenario.reprocessingId, key: { cliente_id: client } });
  // The new simulation is born "pending" and the screen reads it again every 2 s: the screen that says it is done is the signal, and it
  // takes a read more than the 5 s of the default when the machine is busy (the same wait of the proposal above, 15 s).
  const done = { timeout: scenario.real ? 120_000 : 15_000 };
  await expect(page).not.toHaveURL(cascadeUrl, done);
  const again = scenario.real ? await expectedFromApi(page, scenario, ((await (await request.response())!.json()) as Simulation).id, client) : null;
  await expect(cascadeResult(page)).toContainText(again?.summary ?? 'Valor atual 50,00 · pela simulação 37,50 · diferença -12,50', done);
  // The new simulation starts from the value the hand adjustment wrote.
  await expect(cascadeResult(page)).toContainText('Valor atual 50,00');
});
