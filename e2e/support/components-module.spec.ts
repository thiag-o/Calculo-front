// Epic 12 · integration on the simulated API (F220): the Aceite of the epic in the module. The Admin componentizes the group of the
// campaign, the function is sent and published (Aprovador), the instance pins the v1, "Calcular" shows the nested trace; someone
// publishes the v2 and the instance shows the notice, "Simular com a v2" leads to the execution that ran it and "Atualizar para a
// v2" pins it; the Auditor only reads the component, its interface and where it is used. The answers are the simulation's
// (versions-simulation-components.ts), checked against the contract. The real flows of the epic are the ones of e2e/epic-12/.
import type { Page } from '@playwright/test';
import { mainNavigation } from '../epic-2/support/screens';
import { canvas, properties } from '../epic-4/support/screens';
import { canvasNode, openBottomTab, openWorkflowEditor, typeRecordKey, unitRunForm } from '../epic-5/support/screens';
import { fixPeriod } from '../epic-6/support/screens';
import { DATA_MONTH } from '../epic-6/support/campaign';
import { accountMenu, signIn } from './screens';
import { expect, test } from './versions-fixtures';
import { VERSIONS_WORKFLOW } from './versions-campaign';

const FUNCTION_NAME = 'Pontuação da campanha';
const NOTICE = 'Versão nova do componente';
const NEW_MULTIPLIER = '1.25';
const KEY = { nota_id: '10', item_seq: '2' };

const link = (page: Page, name: string) => mainNavigation(page).getByRole('link', { name, exact: true });

async function signOut(page: Page, name: string): Promise<void> {
  if (!(await accountMenu(page, name).isVisible())) await page.goto('/home');
  await accountMenu(page, name).click();
  await page.getByRole('menuitem', { name: 'Sair', exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
}

/** The instance on the canvas: "Pontuação, Componente" (with what comes after it). */
const instanceNode = (page: Page) => canvas(page).getByRole('group', { name: /^Pontuação, Componente/ });

test('o Admin componentiza o grupo, a função é publicada, a instância fixa a v1, o Calcular mostra o trace aninhado, a v2 avisa, simula e atualiza', async ({ page, versions }) => {
  test.setTimeout(120_000);
  await signIn(page, versions.account('admin'));
  await openWorkflowEditor(page, VERSIONS_WORKFLOW);

  await test.step('Componentizar o grupo Pontuação: a instância fica no lugar, sem versão', async () => {
    await canvasNode(page, 'Pontuação', 'Grupo').click();
    await properties(page).getByRole('button', { name: 'Componentizar', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Componentizar o grupo Pontuação' });
    await dialog.getByRole('textbox', { name: 'Nome do workflow função' }).fill(FUNCTION_NAME);
    await dialog.getByRole('button', { name: 'Componentizar', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(`Publique ${FUNCTION_NAME} e escolha a versão aqui.`).first()).toBeVisible();
    expect(versions.workflowIdNamed(FUNCTION_NAME)).toMatch(/^[0-9a-f-]{36}$/);
  });

  const functionId = versions.workflowIdNamed(FUNCTION_NAME);
  const admin = 'Administradora Demonstração';

  await test.step('o Admin envia a v1 da função para revisão', async () => {
    await page.goto(`/workflows/${functionId}/editor`);
    await page.getByRole('button', { name: 'Enviar para revisão', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Enviar para revisão' });
    await dialog.getByRole('textbox', { name: 'Mensagem' }).fill('Pontuação do item da campanha.');
    await dialog.getByRole('button', { name: 'Enviar para revisão', exact: true }).click();
    await expect(page.getByText('Versão 1 enviada para revisão.')).toBeVisible();
  });
  await signOut(page, admin);

  await test.step('o Aprovador aprova e publica a v1 pelas Revisões', async () => {
    await signIn(page, versions.account('approver'));
    await link(page, 'Revisões').click();
    await page.getByRole('button', { name: /^Revisar versão/ }).first().click();
    await page.getByRole('button', { name: 'Aprovar', exact: true }).click();
    await page.getByRole('button', { name: 'Publicar versão', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Publicar versão' });
    await dialog.getByRole('button', { name: 'Publicar versão', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  });
  await signOut(page, 'Aprovador Demonstração');

  await test.step('na instância, o Admin escolhe a v1 e o rascunho deixa de ter problemas', async () => {
    await signIn(page, versions.account('admin'));
    await openWorkflowEditor(page, VERSIONS_WORKFLOW);
    await instanceNode(page).click();
    const panel = properties(page);
    await panel.getByRole('combobox', { name: 'Versão', exact: true }).click();
    await page.getByRole('option', { name: /^v1 · publicada/ }).click();
    await expect(panel.getByRole('combobox', { name: 'Versão', exact: true })).toContainText('v1');
    await expect.poll(() => JSON.stringify(versions.saved())).toContain('"version":1');
  });

  await test.step('Calcular um registro mostra o componente com o trace aninhado', async () => {
    await openBottomTab(page, 'Calcular');
    const form = unitRunForm(page);
    await fixPeriod(form, 'periodo', DATA_MONTH);
    await typeRecordKey(form, KEY);
    await form.getByRole('button', { name: 'Calcular', exact: true }).click();
    await expect(form.getByRole('status').filter({ hasText: 'Resultado do cálculo' })).toHaveText('Resultado do cálculo: ok');
    const inside = form.getByRole('list', { name: 'Blocos de Pontuação' });
    for (const block of ['Fator da categoria', 'Multiplicador', 'Pontos base', 'Pontos']) await expect(inside.getByText(block, { exact: true })).toBeVisible();
    await expect(form.getByRole('region', { name: 'Entradas' }).getByText('grp_pontuacao.fator')).toBeVisible();
    await expect(form.getByRole('region', { name: 'Saídas' }).getByText('45,68')).toBeVisible();
  });

  await test.step('quando a v2 é publicada, a instância mostra o aviso da versão nova', async () => {
    const published = versions.publishFunctionVersion(functionId, 'Regra 4 do Multiplicador em 1,25.', NEW_MULTIPLIER);
    expect(published).toBe(2);
    await page.reload();
    await instanceNode(page).click();
    const notice = page.getByRole('region', { name: NOTICE });
    await expect(notice.getByText(`Há uma versão nova de ${FUNCTION_NAME}: v2`)).toBeVisible();
    await expect(notice.getByText('Mensagem: Regra 4 do Multiplicador em 1,25.')).toBeVisible();
  });

  await test.step('Simular com a v2 leva à execução que rodou a v2, sem salvar o rascunho', async () => {
    const saved = versions.saved();
    await page.getByRole('region', { name: NOTICE }).getByRole('button', { name: 'Simular com a v2', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Simular' });
    await expect(dialog.getByText(`Pontuação: v1 → v2 só nesta simulação`)).toBeVisible();
    await fixPeriod(dialog, 'periodo', DATA_MONTH);
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await expect(page).toHaveURL(/\/executions\/[0-9a-f-]{36}$/);
    const posted = versions.calls().filter((call) => call.method === 'POST' && call.path.endsWith('/simulations')).at(-1);
    expect(posted?.body).toMatchObject({ component_versions: [{ node_id: 'grp_pontuacao', version: 2 }] });
    expect(versions.saved()).toEqual(saved);
  });

  await test.step('Atualizar para a v2 fixa a versão nova na instância', async () => {
    await page.goto(`/workflows/${versions.versions()[0]!.workflow_id}/editor`);
    await instanceNode(page).click();
    await page.getByRole('region', { name: NOTICE }).getByRole('button', { name: 'Atualizar para a v2', exact: true }).click();
    await expect(page.getByText('Atualizado para a v2.')).toBeVisible();
    await expect.poll(() => JSON.stringify(versions.saved())).toContain('"version":2');
  });

  await signOut(page, admin);

  await test.step('o Auditor só lê: o componente, a interface e o Usado em', async () => {
    await signIn(page, versions.account('auditor'));
    const writes: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      const reading = ['GET', 'OPTIONS'].includes(request.method()) || /\/draft\/(analysis|test-runs)$/.test(path);
      if (path.startsWith('/v1/') && !path.startsWith('/v1/session') && !reading) writes.push(`${request.method()} ${path}`);
    });
    await page.goto(`/workflows/${functionId}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Interface' })).toBeVisible();
    const usedIn = page.getByRole('heading', { level: 2, name: 'Usado em' });
    await expect(usedIn).toBeVisible();
    await expect(page.getByText(VERSIONS_WORKFLOW).first()).toBeVisible();
    await page.goto(`/workflows/${versions.versions()[0]!.workflow_id}/editor`);
    await instanceNode(page).click();
    await expect(page.getByRole('button', { name: /^Abrir componente/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Simular com a v2' })).toHaveCount(0);
    expect(writes).toEqual([]);
  });
});
