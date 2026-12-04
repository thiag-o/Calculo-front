// Epic 9 · integration on the simulated API (F165): the Admin creates an Estado block with a new state on the reference campaign,
// writes the rule with `estado`, sees the Prévia and "Calcular" and, in Estados, adjusts the value of the budget; the Auditor sees
// the block, the panel and the statement only for reading, without "Ajustar valor" nor "Simular cascata"; whoever has no
// `states.view` has no Estados item. The answers of the preview, of "Calcular", of the states and of the cascade are the contract's
// examples (states-simulation.ts). The real-mode flows of the epic are the ones of e2e/epic-9/ (F166).
import type { Page } from '@playwright/test';
import { mainNavigation } from '../epic-2/support/screens';
import { draftSaved, layers, properties, writeFormula } from '../epic-4/support/screens';
import { calculate, escape, openBottomTab, openWorkflowEditor, previewPanel, runPreview, sampleRecord, unitRunForm } from '../epic-5/support/screens';
import type { Schemas } from './contract';
import { signIn } from './screens';
import { BASE_WORKFLOW, BUDGET_WORKFLOW } from './states-campaign';
import { expect, test } from './states-fixtures';

const NEW_STATE = 'Reserva de pontos';
const RULE = 'estado - MÍN(pontos, estado)';
const BUDGET_STATE = 'Orçamento da campanha';
/** The execution of the budget the contract's examples give (the statement's "Execução 3f2a1c"). */
const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c21';

const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Incluir bloco' });
const estadosLink = (page: Page) => mainNavigation(page).getByRole('link', { name: 'Estados', exact: true });
const stateBlockNode = (page: Page, name: string) =>
  page.getByRole('region', { name: 'Canvas', exact: true }).getByRole('group', { name: new RegExp(`^${escape(name)}, Estado`) });

/** The screen of a state: its title, and the box with the current value. */
const stateTitle = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const currentValue = (page: Page) => page.getByRole('region', { name: 'Valor atual', exact: true });

/** "Novo estado" of the "Novo bloco de Estado" dialog: a global decimal state with a fixed initial value. */
async function createState(page: Page, name: string, fixed: string): Promise<void> {
  const block = page.getByRole('dialog', { name: 'Novo bloco de Estado' });
  // "Novo estado…" replaces the dialog by the one of the state: no `choose`, which waits for the select to show the option.
  await block.getByRole('combobox', { name: 'Estado', exact: true }).click();
  await page.getByRole('option', { name: 'Novo estado…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo estado' });
  await dialog.getByRole('textbox', { name: 'Nome', exact: true }).fill(name);
  await dialog.getByRole('textbox', { name: 'Valor', exact: true }).fill(fixed);
  await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

test('o Admin cria o bloco com um estado novo, vê a Prévia e o Calcular e ajusta o valor em Estados', async ({ page, states }) => {
  test.setTimeout(120_000);
  await signIn(page, states.account('admin'));
  await openWorkflowEditor(page, BASE_WORKFLOW);
  await expect(page.getByRole('region', { name: 'Canvas', exact: true }).getByRole('group', { name: /, Estado/ })).toHaveCount(0);

  await test.step('o bloco nasce do estado novo, com a saída padrão', async () => {
    await toolbar(page).getByRole('button', { name: 'Estado', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Novo bloco de Estado' });
    // Nothing is created before a state is chosen, and the button says why.
    await expect(dialog.getByRole('button', { name: 'Criar bloco', exact: true })).toHaveAttribute('aria-disabled', 'true');
    await createState(page, NEW_STATE, '200,00');
    await dialog.getByRole('button', { name: 'Criar bloco', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(stateBlockNode(page, NEW_STATE)).toBeVisible();
    await expect(layers(page).getByRole('treeitem', { name: new RegExp(`^${escape(NEW_STATE)} , Estado`) })).toBeVisible();
    await expect(properties(page).getByRole('region', { name: 'Estado', exact: true })).toBeVisible();
  });

  await test.step('a regra com estado vai para o rascunho', async () => {
    const saved = draftSaved(page, (definition) => JSON.stringify(definition).includes(RULE));
    await writeFormula(page, properties(page).getByRole('textbox', { name: `Regra de atualização de ${NEW_STATE}`, exact: true }), RULE);
    const body = ((await saved).request().postDataJSON() as { definition: Schemas['WorkflowDefinition'] }).definition;
    const block = body.root.nodes.find((node) => node.type === 'state');
    expect(block).toMatchObject({ type: 'state', name: NEW_STATE, key: [], update: RULE });
    expect(states.state(NEW_STATE)?.body).toMatchObject({ value_type: 'decimal', scale: 2, key: [], initial_value: { kind: 'fixed', value: '200.00' } });
    await expect(page.getByRole('tab', { name: /^Problemas \d+/ })).toHaveCount(0);
  });

  await test.step('a Prévia mostra o estado', async () => {
    await openBottomTab(page, 'Prévia');
    const response = await runPreview(page);
    expect(response.status(), 'rodar a prévia').toBe(200);
    const line = previewPanel(page).getByRole('listitem').filter({ hasText: `${NEW_STATE}:` }).last();
    await expect(line).toContainText('começa em 200,00 · termina em 0,00 · 48 registros aplicados');
    await expect(line).toContainText('valor inicial');
  });

  await test.step('o Calcular do registro (1, 1) mostra o antes e o depois', async () => {
    await openBottomTab(page, 'Calcular');
    const form = unitRunForm(page);
    await sampleRecord(form, { nota_id: '1', item_seq: '1' }).click();
    const response = await calculate(page, form);
    expect(response.status(), 'calcular').toBe(200);
    await expect(form.getByRole('status')).toHaveText('Resultado do cálculo: ok');
    await expect(form).toContainText('Antes 200,00 · depois 176,66');
    await expect(form).toContainText('O Calcular não altera o estado.');
  });

  await test.step('Abrir estado leva à tela do estado, que ainda não tem valor', async () => {
    await properties(page).getByRole('button', { name: 'Abrir estado', exact: true }).click();
    await expect(stateTitle(page, NEW_STATE)).toBeVisible();
    await expect(currentValue(page)).toContainText('Ainda sem valor');
    await expect(currentValue(page).getByRole('button', { name: 'Ajustar valor', exact: true })).toHaveAttribute('aria-disabled', 'true');
    await expect(currentValue(page)).toContainText('O estado ainda não tem valor: ele nasce na primeira execução.');
  });

  await test.step('em Estados, a lista abre o orçamento e o valor é ajustado', async () => {
    await estadosLink(page).click();
    const list = page.getByRole('table', { name: 'Estados do tenant', exact: true });
    await expect(list).toContainText('Ainda sem valor');
    await expect(list).toContainText('8 chaves');
    await list.getByText(BUDGET_STATE, { exact: true }).click();
    await expect(stateTitle(page, BUDGET_STATE)).toBeVisible();
    await expect(currentValue(page)).toContainText('0,00');
    await expect(currentValue(page)).toContainText('versão 49');

    await currentValue(page).getByRole('button', { name: 'Ajustar valor', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Ajustar valor' });
    await dialog.getByRole('textbox', { name: 'Novo valor', exact: true }).fill('500,00');
    await dialog.getByRole('textbox', { name: 'Motivo', exact: true }).fill('Aporte extra aprovado pela diretoria');
    const adjusted = page.waitForResponse((response) => response.request().method() === 'POST' && /\/v1\/states\/[^/]+\/adjustments$/.test(new URL(response.url()).pathname));
    await dialog.getByRole('button', { name: 'Ajustar valor', exact: true }).click();
    const response = await adjusted;
    expect(response.status(), 'ajustar o valor').toBe(201);
    expect(response.request().postDataJSON()).toEqual({
      key: null,
      expected_version: 49,
      value: '500.00',
      reason: 'Aporte extra aprovado pela diretoria',
      cascade_simulation_id: null,
    });
    await expect(dialog).toHaveCount(0);
    await expect(currentValue(page)).toContainText('500,00');
    await expect(currentValue(page)).toContainText('versão 50');
    await expect(page.getByRole('table', { name: 'Extrato', exact: true })).toContainText('Aporte extra aprovado pela diretoria');
    expect(states.state(BUDGET_STATE)?.body.current).toMatchObject({ value: '500.00', version: 50 });
  });
});

test('o Auditor vê o bloco, o painel e o extrato só para leitura, sem Ajustar valor nem Simular cascata', async ({ page, states }) => {
  test.setTimeout(90_000);
  await signIn(page, states.account('auditor'));
  const writes: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/v1/') && !path.startsWith('/v1/session') && !path.endsWith('/draft/test-runs') && !['GET', 'OPTIONS'].includes(request.method())) writes.push(`${request.method()} ${path}`);
  });
  await expect(estadosLink(page)).toBeVisible();

  await test.step('o bloco de Estado, com os campos desabilitados', async () => {
    await openWorkflowEditor(page, BUDGET_WORKFLOW);
    await expect(page.getByText('Só leitura', { exact: true })).toBeVisible();
    await expect(toolbar(page)).toHaveCount(0);
    await expect(page.getByRole('tablist', { name: 'Painel inferior' }).getByRole('tab')).toHaveText(['Problemas', 'Testes']);
    // The blocks overlap on the canvas of the reference campaign: the layers select it.
    await expect(stateBlockNode(page, 'Orçamento')).toBeVisible();
    await layers(page).getByRole('treeitem', { name: /^Orçamento , Estado/ }).click();
    const block = properties(page).getByRole('region', { name: 'Estado', exact: true });
    await expect(block.getByRole('textbox', { name: /^Nome do bloco/ })).toBeDisabled();
    await expect(block.getByRole('button', { name: /^Editar estado/ })).toHaveCount(0);
    await expect(block.getByRole('button', { name: 'Abrir estado', exact: true })).toBeVisible();
  });

  await test.step('o painel da execução tem a seção Estado e abre o estado', async () => {
    await page.goto(`/executions/${EXECUTION_ID}`);
    await expect(page.getByRole('heading', { level: 1, name: BUDGET_WORKFLOW, exact: true })).toBeVisible();
    const section = page.getByRole('region', { name: 'Estado', exact: true });
    await expect(section).toContainText('Orçamento da campanha · 1.000,00 → 0,00 · 48 registros · versão 49');
    await section.getByRole('button', { name: 'Abrir estado', exact: true }).click();
    await expect(stateTitle(page, BUDGET_STATE)).toBeVisible();
  });

  await test.step('o estado: valor e extrato, sem ações', async () => {
    await expect(currentValue(page)).toContainText('0,00');
    await expect(page.getByRole('table', { name: 'Extrato', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ajustar valor', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Simular cascata', exact: true })).toHaveCount(0);
  });

  expect(writes, 'o Auditor não grava nada').toEqual([]);
  expect(states.calls().some((call) => call.method !== 'GET' && !call.path.endsWith('/draft/test-runs'))).toBe(false);
});

test('sem states.view o item Estados some', async ({ page, states }) => {
  await signIn(page, states.account('configurator'));
  await expect(mainNavigation(page).getByRole('link', { name: 'Workflows', exact: true })).toBeVisible();
  await expect(estadosLink(page)).toHaveCount(0);
  // The address does not open the screen either: the module goes back to the first screen.
  await page.goto('/states');
  await expect(page.getByRole('heading', { level: 1, name: 'Início', exact: true })).toBeVisible();
});
