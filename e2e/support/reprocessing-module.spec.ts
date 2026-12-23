// Epic 11 · integration on the simulated API (F198): the Admin publishes the v2 of a copy of the "Campanha de referência —
// versões", reprocesses the v1 batch from its panel, sees the diff against what was delivered, confirms the delivery and
// downloads the CSV (the changed keys with the next revision, the equal ones as they were); debugs a record with error on the
// full-screen "Depurar" and comes back; the Auditor sees the diff, the dismissals and the debug, and nothing that writes. The
// answers are the simulation's (versions-simulation.ts, reprocessing-simulation.ts) over the epic 7 engine. The real flows of
// the epic are the ones of CK11.
import type { Locator, Page } from '@playwright/test';
import { callApi, suffix } from '../epic-2/support/screens';
import { DATA_MONTH } from '../epic-7/support/campaign';
import { executionPanel, panelStatus } from '../epic-7/support/screens';
import { csvByColumn, csvLine } from '../epic-9/support/screens';
import { expect, test } from '../epic-10/support/fixtures';
import {
  decideVersion,
  prepareVersionsCopy,
  setMultiplier,
  signInAfterApi,
  submitVersion,
  updateT1,
  useApiAs,
  type VersionsCopy,
} from '../epic-10/support/screens';
import type { Schemas } from './contract';
import { T1_JUSTIFICATION, T1_V2_POINTS, V2_MESSAGE, V2_MULTIPLIER, recordsChangedBy } from './versions-campaign';

type Epic10 = Parameters<typeof prepareVersionsCopy>[1];
type Execution = Schemas['Execution'];

const reprocessButton = (scope: Page | Locator) => scope.getByRole('button', { name: 'Reprocessar', exact: true });
const debugButtons = (page: Page) => page.getByRole('button', { name: /^Depurar nota_id/ });

/** A copy with its v1 and a batch of February 2026 run on it (through the API, by the Admin). */
async function copyWithBatch(page: Page, epic10: Epic10): Promise<{ copy: VersionsCopy; origin: Execution }> {
  const copy = await prepareVersionsCopy(page, epic10, `Campanha reprocessamento e2e ${suffix()}`);
  const triggered = await callApi(page, copy.apiOrigin, 'POST', `/v1/workflows/${copy.id}/executions`, {
    version: 1,
    parameters: { periodo: DATA_MONTH },
    confirm_overlap: false,
  } satisfies Schemas['NewExecution']);
  expect(triggered.status, `executar o lote da v1 (${String(triggered.code)})`).toBe(202);
  // The execution is born `pending`: each read finds it one phase further, until it ends.
  const path = `/v1/executions/${(triggered.body as Execution).id}`;
  let origin = triggered.body as Execution;
  await expect
    .poll(async () => {
      origin = (await callApi(page, copy.apiOrigin, 'GET', path)).body as Execution;
      return origin.finished_at;
    })
    .not.toBeNull();
  return { copy, origin };
}

/** The roteiro up to the v2 published, through the API (the Configurador changes, the Aprovador decides). */
async function publishV2(page: Page, epic10: Epic10, copy: VersionsCopy): Promise<void> {
  await useApiAs(page, copy.apiOrigin, epic10.account('configurator'));
  await setMultiplier(page, copy.apiOrigin, copy.id, V2_MULTIPLIER);
  await useApiAs(page, copy.apiOrigin, epic10.account('approver'));
  await updateT1(page, copy.apiOrigin, copy.id, T1_V2_POINTS, T1_JUSTIFICATION);
  await useApiAs(page, copy.apiOrigin, epic10.account('configurator'));
  await submitVersion(page, copy.apiOrigin, copy.id, V2_MESSAGE);
  await useApiAs(page, copy.apiOrigin, epic10.account('approver'));
  await decideVersion(page, copy.apiOrigin, copy.id, 2, 'approval');
  await decideVersion(page, copy.apiOrigin, copy.id, 2, 'publication');
}

/** The keys of the records with error of an execution, through the API. */
async function failedKeys(page: Page, apiOrigin: string, executionId: string): Promise<string[]> {
  const read = await callApi(page, apiOrigin, 'GET', `/v1/executions/${executionId}/records?status=error`);
  expect(read.status, 'ler os registros com erro').toBe(200);
  return (read.body as Schemas['ExecutionRecordList']).items.flatMap((record) => (record.result_key ? [record.result_key] : []));
}

test('o Admin reprocessa a execução da v1 com a v2, vê o diff, confirma a entrega e baixa o CSV', async ({ page, epic10 }) => {
  test.skip(epic10.mode === 'real', 'Só no simulado: o fluxo real do épico 11 é o do CK11.');
  test.setTimeout(150_000);
  const { copy, origin } = await copyWithBatch(page, epic10);
  await publishV2(page, epic10, copy);
  await signInAfterApi(page, epic10, copy.apiOrigin, 'admin');
  const changed = recordsChangedBy(V2_MULTIPLIER);
  expect(changed.length, 'a v2 muda registros da campanha').toBeGreaterThan(0);

  await test.step('Reprocessar, no painel da execução da v1, pede a versão publicada e abre o reprocessamento', async () => {
    await page.goto(`/executions/${origin.id}`);
    await expect(panelStatus(executionPanel(page, copy.name))).toHaveText('Com erros');
    await reprocessButton(page).click();
    const dialog = page.getByRole('dialog', { name: 'Reprocessar', exact: true });
    await expect(dialog.getByText('Versão 2 (publicada)')).toBeVisible();
    await expect(dialog.getByText('A execução de origem usou a v1.')).toBeVisible();
    await reprocessButton(dialog).click();
    await expect(page.getByText(/^Aguardando confirmação · confirme até/)).toBeVisible();
  });

  await test.step('o diff contra as entregas: o que muda, com o antes e o depois', async () => {
    const summary = page.getByRole('group', { name: 'Resumo das diferenças', exact: true });
    await expect(summary).toContainText(`${String(changed.length)} ${changed.length === 1 ? 'muda' : 'mudam'}`);
    const [record] = changed;
    const row = page.getByRole('row').filter({ hasText: new RegExp(`nota_id ${record!.key.nota_id} · item_seq ${record!.key.item_seq}(?!\\d)[\\s\\S]*Muda`) });
    await expect(row).toContainText(record!.before.replace('.', ','));
    await expect(row).toContainText(record!.after.replace('.', ','));
  });

  await test.step('Confirmar entrega entrega só o que mudou, com a revisão 2, e o CSV traz o resto como estava', async () => {
    await page.getByRole('button', { name: 'Confirmar entrega', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: /^Entregar \d+ registros? com a revisão nova\?$/ });
    await dialog.getByRole('button', { name: 'Confirmar entrega', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const panel = executionPanel(page, copy.name);
    await expect(panelStatus(panel)).toHaveText('Com erros', { timeout: 20_000 });

    const rows = await csvByColumn(page, panel);
    const [record] = changed;
    const line = csvLine(rows, record!.key);
    expect(line?.pontos, 'o registro que mudou, com o valor da v2').toBe(record!.after);
    expect(line?.revision, 'a revisão seguinte').toBe('2');
    expect(line?.workflow_version).toBe('2');
    // As in the CSV of the back (OutputLayout.row): every line carries the version and the run of this reprocessing; only the
    // revision is per key (the equal ones keep the 1 of their first delivery).
    const reprocessingId = new URL(page.url()).pathname.split('/').pop();
    expect(reprocessingId, 'o id do reprocessamento na tela').toMatch(/^[0-9a-f-]{36}$/);
    expect(reprocessingId, 'o reprocessamento tem outro id que a origem').not.toBe(origin.id);
    expect(new Set(rows.map((row) => row.workflow_version)), 'a versão 2 em toda linha, também nas iguais').toEqual(new Set(['2']));
    expect(new Set(rows.map((row) => row.run_id)), 'o run_id do reprocessamento em toda linha').toEqual(new Set([reprocessingId]));
    const untouched = rows.find((row) => row.revision === '1');
    expect(untouched, 'há um registro igual, com a revisão 1').toBeDefined();
  });
});

test('ignorar um grupo de erro sem registros responde 409 record_not_failed e não grava evento', async ({ page, epic10 }) => {
  test.skip(epic10.mode === 'real', 'Só no simulado: o fluxo real do épico 11 é o do CK11.');
  test.setTimeout(120_000);
  const { copy, origin } = await copyWithBatch(page, epic10);
  const dismissals = `/v1/executions/${origin.id}/dismissals`;
  const events = async () => {
    const read = await callApi(page, copy.apiOrigin, 'GET', `/v1/audit/configuration-events?type=execution_records_dismissed&entity_id=${origin.id}`);
    expect(read.status, 'ler a auditoria').toBe(200);
    return (read.body as Schemas['ConfigurationEventList']).items;
  };
  const read = await callApi(page, copy.apiOrigin, 'GET', `/v1/executions/${origin.id}`);
  const [group] = (read.body as Execution).error_groups;
  expect(group, 'a v1 tem um grupo de erro').toBeDefined();
  const justification = 'Item de teste, sem pontuação nesta campanha.';

  const first = await callApi(page, copy.apiOrigin, 'POST', dismissals, { error_group: { node_id: group!.node_id, code: group!.code }, justification } satisfies Schemas['DismissalRequest']);
  expect(first.status, `ignorar o grupo com registros (${String(first.code)})`).toBe(200);
  expect(await events(), 'o evento do grupo ignorado').toHaveLength(1);

  // The group is empty now: the back answers `409 record_not_failed` with no key and writes nothing (dismissals.py, _keys_of_group).
  const again = await callApi(page, copy.apiOrigin, 'POST', dismissals, { error_group: { node_id: group!.node_id, code: group!.code }, justification } satisfies Schemas['DismissalRequest']);
  expect(again.status, 'ignorar o grupo sem registros').toBe(409);
  expect(again.code).toBe('record_not_failed');
  expect((again.body as { result_keys?: string[] }).result_keys).toEqual([]);
  const unknown = await callApi(page, copy.apiOrigin, 'POST', dismissals, { error_group: { node_id: group!.node_id, code: 'division_by_zero' }, justification } satisfies Schemas['DismissalRequest']);
  expect(unknown.status, 'ignorar um grupo sem nenhum registro (código que a execução não tem)').toBe(409);
  expect(unknown.code).toBe('record_not_failed');
  expect(await events(), 'nenhum evento novo').toHaveLength(1);
});

test('reprocessar com uma versão que não é a publicada responde 409 version_not_published com published_version (F230)', async ({ page, epic10 }) => {
  test.skip(epic10.mode === 'real', 'Só no simulado: o fluxo real do épico 11 é o do CK11.');
  test.setTimeout(150_000);
  const { copy, origin } = await copyWithBatch(page, epic10);
  await publishV2(page, epic10, copy);
  await useApiAs(page, copy.apiOrigin, epic10.account('admin'));

  // As the contract and the back: the code and the body of the `ReprocessingConflictProblem`, not `published_version_changed`.
  const refused = await callApi(page, copy.apiOrigin, 'POST', `/v1/executions/${origin.id}/reprocessings`, { version: 1 } satisfies Schemas['ReprocessingRequest']);
  expect(refused.status).toBe(409);
  expect(refused.code).toBe('version_not_published');
  expect(refused.body).toEqual({
    type: 'about:blank',
    title: 'Conflito',
    status: 409,
    detail: 'Só a versão publicada pode reprocessar. Publique a v1 ou use a v2.',
    code: 'version_not_published',
    published_version: 2,
  });

  const accepted = await callApi(page, copy.apiOrigin, 'POST', `/v1/executions/${origin.id}/reprocessings`, { version: 2 } satisfies Schemas['ReprocessingRequest']);
  expect(accepted.status, 'a versão publicada reprocessa').toBe(202);
});

test('o Admin depura um registro com erro: tela cheia com o canvas da definição congelada, e volta para a execução', async ({ page, epic10 }) => {
  test.skip(epic10.mode === 'real', 'Só no simulado: o fluxo real do épico 11 é o do CK11.');
  test.setTimeout(120_000);
  const { copy, origin } = await copyWithBatch(page, epic10);
  await signInAfterApi(page, epic10, copy.apiOrigin, 'admin');

  await page.goto(`/executions/${origin.id}`);
  await expect(panelStatus(executionPanel(page, copy.name))).toHaveText('Com erros');
  await debugButtons(page).first().click();

  await expect(page).toHaveURL(new RegExp(`/executions/${origin.id}/records/[0-9a-f]{64}/debug$`));
  await expect(page.getByRole('heading', { level: 1, name: /^Depurar o registro nota_id/ })).toBeVisible();
  // The canvas is the editor's, read-only, over the definition the execution ran.
  await expect(page.getByRole('group', { name: /Tabela de Decisão|Cálculo/ }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Voltar para a execução' }).click();
  await expect(page).toHaveURL(new RegExp(`/executions/${origin.id}$`));
  await expect(executionPanel(page, copy.name)).toBeVisible();
});

test('o Auditor vê o diff, os ignorados e a depuração, e nada que escreve', async ({ page, epic10 }) => {
  test.skip(epic10.mode === 'real', 'Só no simulado: o fluxo real do épico 11 é o do CK11.');
  test.setTimeout(150_000);
  const { copy, origin } = await copyWithBatch(page, epic10);
  const keys = await failedKeys(page, copy.apiOrigin, origin.id);
  expect(keys.length, 'a v1 tem registros com erro').toBeGreaterThan(0);
  const dismissed = await callApi(page, copy.apiOrigin, 'POST', `/v1/executions/${origin.id}/dismissals`, {
    result_keys: [keys[0]!],
    justification: 'Item de teste, sem pontuação nesta campanha.',
  } satisfies Schemas['DismissalRequest']);
  expect(dismissed.status, `ignorar um registro (${String(dismissed.code)})`).toBe(200);
  await publishV2(page, epic10, copy);
  await useApiAs(page, copy.apiOrigin, epic10.account('admin'));
  const reprocessing = await callApi(page, copy.apiOrigin, 'POST', `/v1/executions/${origin.id}/reprocessings`, {});
  expect(reprocessing.status, `reprocessar pela API (${String(reprocessing.code)})`).toBe(202);
  await signInAfterApi(page, epic10, copy.apiOrigin, 'auditor');
  const writes: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() !== 'GET' && request.method() !== 'OPTIONS' && pathname.startsWith('/v1/') && !pathname.startsWith('/v1/session')) writes.push(`${request.method()} ${pathname}`);
  });

  await test.step('o reprocessamento aguarda a confirmação, o diff aparece e não há Confirmar entrega', async () => {
    await page.goto(`/executions/${(reprocessing.body as Execution).id}`);
    await expect(page.getByText(/^Aguardando confirmação · confirme até/)).toBeVisible();
    await expect(page.getByRole('group', { name: 'Resumo das diferenças', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirmar entrega', exact: true })).toHaveCount(0);
  });

  await test.step('a execução de origem mostra os ignorados e não oferece Reprocessar nem Ignorar', async () => {
    await page.goto(`/executions/${origin.id}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Ignorados', exact: true })).toBeVisible();
    await expect(page.getByText('Item de teste, sem pontuação nesta campanha.')).toBeVisible();
    await expect(reprocessButton(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Reprocessar falhas', exact: true })).toHaveCount(0);
  });

  await test.step('Depurar abre para leitura, sem Salvar como teste', async () => {
    await debugButtons(page).first().click();
    await expect(page.getByRole('heading', { level: 1, name: /^Depurar o registro nota_id/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Salvar como teste', exact: true })).toHaveCount(0);
  });

  // The analysis of the frozen definition is a POST that only reads (D67).
  expect(writes.filter((write) => !write.endsWith('/draft/analysis'))).toEqual([]);
});
