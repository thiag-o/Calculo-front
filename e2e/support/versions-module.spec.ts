// Epic 10 · integration on the simulated API (F181): the Admin changes the multiplier of rule 4 of the reference campaign, sees
// the test of the client fail and "Enviar para revisão" disabled with the reason; the Aprovador changes the test with the
// justification; the Admin sends the version; the Aprovador opens it from Revisões, sees the changes and the highlighted test,
// approves and publishes; Descrição and the workflow menu follow; the Auditor only reads, and the absence of Revisões without `workflows.view`
// is a module test (versionsByRole). The answers are the contract's examples (versions-simulation.ts). The real flows are e2e/epic-10/ (F182).
import type { Locator, Page } from '@playwright/test';
import { mainNavigation } from '../epic-2/support/screens';
import { draftSaved, properties, writeFormula } from '../epic-4/support/screens';
import { openWorkflowEditor } from '../epic-5/support/screens';
import { accountMenu, signIn } from './screens';
import { expect, test } from './versions-fixtures';
import { T1_NAME, VERSIONS_WORKFLOW } from './versions-campaign';

const NEW_LINE_OUTPUT = '18.75';
const JUSTIFICATION = 'Cliente aprovou o multiplicador de 1,25 para PE.';
const MESSAGE = 'Multiplicador de PE de 1,10 para 1,25';

/** Types a Decision Table cell: a double click edits it, Tab leaves it. */
async function fillCell(grid: Locator, rule: number, column: number, text: string): Promise<void> {
  const row = grid.getByRole('row').filter({ has: grid.page().getByRole('rowheader', { name: `Regra ${String(rule)}`, exact: true }) });
  await row.getByRole('gridcell').nth(column).dblclick();
  const input = grid.getByRole('textbox', { name: new RegExp(`^Regra ${String(rule)}, `) });
  await input.fill(text);
  await input.press('Tab');
}

async function signOut(page: Page, name: string): Promise<void> {
  // The editor takes the whole window: the account menu is on the other screens.
  if (!(await accountMenu(page, name).isVisible())) await page.goto('/home');
  await accountMenu(page, name).click();
  await page.getByRole('menuitem', { name: 'Sair', exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
}

const link = (page: Page, name: string) => mainNavigation(page).getByRole('link', { name, exact: true });

test('o Admin muda a regra, o teste do cliente falha; o Aprovador o altera; a versão é enviada, aprovada e publicada', async ({ page, versions }) => {
  test.setTimeout(150_000);
  await signIn(page, versions.account('admin'));
  await openWorkflowEditor(page, VERSIONS_WORKFLOW);

  await test.step('a regra 4 de Multiplicador passa a 1.25 e o rascunho é salvo', async () => {
    const table = page.getByRole('region', { name: 'Canvas', exact: true }).getByRole('group', { name: /^Multiplicador, Tabela de Decisão/ });
    await table.click();
    const saved = draftSaved(page, (definition) => JSON.stringify(definition).includes('"1.25"'));
    await properties(page).getByRole('button', { name: 'Abrir tabela', exact: true }).click();
    const region = page.getByRole('region', { name: 'Tabela de Decisão Multiplicador' });
    const grid = region.getByRole('grid', { name: 'Regras de Multiplicador' });
    await fillCell(grid, 4, 4, '1.25');
    await saved;
    await region.getByRole('button', { name: 'Voltar ao canvas', exact: true }).click();
  });

  await test.step('Rodar testes: 1 falhando e o envio desabilitado com o motivo', async () => {
    await page.getByRole('button', { name: 'Rodar testes', exact: true }).click();
    await page.getByRole('tablist', { name: 'Painel inferior' }).getByRole('tab', { name: 'Testes', exact: true }).click();
    await expect(page.getByText('4 passando · 1 falhando').first()).toBeVisible();
    const submit = page.getByRole('button', { name: 'Enviar para revisão', exact: true });
    await expect(submit).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByText('Resolva 1 teste para enviar')).toBeVisible();
    expect(versions.versions().map((version) => version.number)).toEqual([1]);
  });

  const admin = 'Administradora Demonstração';
  await signOut(page, admin);

  await test.step('o Aprovador altera o teste T1 com a justificativa', async () => {
    await signIn(page, versions.account('approver'));
    await page.goto(`/workflows/${versions.versions()[0]!.workflow_id}/tests`);
    await page.getByRole('button', { name: `Mais ações para o teste ${T1_NAME}` }).click();
    await page.getByRole('menuitem', { name: 'Editar', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Editar teste' });
    const line = dialog.getByRole('textbox', { name: 'Linha do teste' });
    // The line field (Monaco) only has its text while focused: the new line is the stored one with the new output.
    const stored = versions.tests().find((test) => test.name === T1_NAME)?.line ?? '';
    await writeFormula(page, line, stored.replace('pontos = 16.50', `pontos = ${NEW_LINE_OUTPUT}`));
    await dialog.getByRole('button', { name: 'Salvar teste', exact: true }).click();
    const justification = page.getByRole('dialog', { name: 'Justificativa da mudança' });
    await justification.getByRole('textbox', { name: 'Justificativa' }).fill(JUSTIFICATION);
    await justification.getByRole('button', { name: 'Salvar teste', exact: true }).click();
    await expect(page.getByText(`Teste ${T1_NAME} salvo.`)).toBeVisible();
    expect(versions.tests().find((test) => test.name === T1_NAME)?.line).toContain(`pontos = ${NEW_LINE_OUTPUT}`);
  });
  await signOut(page, 'Aprovador Demonstração');

  await test.step('o Admin roda os testes de novo e envia a versão com a mensagem', async () => {
    await signIn(page, versions.account('admin'));
    await openWorkflowEditor(page, VERSIONS_WORKFLOW);
    await page.getByRole('button', { name: 'Rodar testes', exact: true }).click();
    await page.getByRole('tablist', { name: 'Painel inferior' }).getByRole('tab', { name: 'Testes', exact: true }).click();
    await expect(page.getByText('5 passando').first()).toBeVisible();
    await page.getByRole('button', { name: 'Enviar para revisão', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Enviar para revisão' });
    await dialog.getByRole('textbox', { name: 'Mensagem' }).fill(MESSAGE);
    await dialog.getByRole('button', { name: 'Enviar para revisão', exact: true }).click();
    await expect(page.getByText('Versão 2 enviada para revisão.')).toBeVisible();
    expect(versions.versions()[0]).toMatchObject({ number: 2, status: 'in_review' });
  });
  await signOut(page, admin);

  await test.step('o Aprovador abre a versão pelas Revisões, vê o que muda e aprova', async () => {
    await signIn(page, versions.account('approver'));
    await link(page, 'Revisões').click();
    await page.getByRole('button', { name: /^Revisar versão/ }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Versão 2' })).toBeVisible();
    await expect(page.getByText(MESSAGE).first()).toBeVisible();
    await page.getByRole('button', { name: 'Aprovar', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Aprovar', exact: true })).toHaveCount(0);
    expect(versions.versions()[0]?.status).toBe('approved');
  });

  await test.step('o Aprovador publica a versão e a Descrição mostra o multiplicador novo', async () => {
    await page.getByRole('button', { name: 'Publicar versão', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Publicar versão' });
    await dialog.getByRole('button', { name: 'Publicar versão', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => versions.versions()[0]?.status).toBe('published');
    await expect.poll(() => versions.versions().find((version) => version.number === 1)?.status).toBe('superseded');
    await link(page, 'Descrição').click();
    await expect(page.getByRole('button', { name: 'Baixar Markdown' })).toBeVisible();
    await expect(page.getByText('1,25').first()).toBeVisible();
  });
});

test('o Auditor só lê as versões e a Descrição; o menu do workflow tem as abas novas', async ({ page, versions }) => {
  test.setTimeout(90_000);
  await signIn(page, versions.account('auditor'));
  const writes: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/v1/') && !path.startsWith('/v1/session') && !['GET', 'OPTIONS'].includes(request.method())) writes.push(`${request.method()} ${path}`);
  });
  await link(page, 'Workflows').click();
  await page.getByText(VERSIONS_WORKFLOW, { exact: true }).first().click();
  for (const name of ['Visão geral', 'Versões', 'Execuções', 'Testes', 'Descrição']) await expect(link(page, name)).toBeVisible();
  await link(page, 'Descrição').click();
  await expect(page.getByRole('button', { name: 'Baixar Markdown' })).toBeVisible();
  expect(writes).toEqual([]);
});
