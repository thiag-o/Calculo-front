// Epic 10 · roteiro 19 and the roles (global plan): Auditoria › Configuração filtered by the workflow, from "Ver histórico na
// auditoria" of Versões, lists the decisions newest first (the return, the submission of the v3, the publication, the approval
// and the submission of the v2, the change of T1), with who; the detail of the change of the test brings the justification.
// The Auditor only reads: the version in review without the decisions, the tests without the changes, and nothing written.
// The Configurador sends but does not decide.
import { suffix } from '../epic-2/support/screens';
import { changeDraft } from '../epic-6/support/screens';
import { RETURN_REASON, T1_JUSTIFICATION, T1_NAME } from '../support/versions-campaign';
import { expect, test } from './support/fixtures';
import {
  decideVersion,
  openTestMenu,
  openVersion,
  openWorkflowItem,
  prepareVersion2,
  signInAfterApi,
  submitVersion,
  switchAccount,
  testRunPanel,
  useApiAs,
  versionHeading,
} from './support/screens';

const DECISIONS = ['Aprovar', 'Devolver', 'Publicar versão'];

test('Auditoria › Configuração do workflow: devolução, envio, publicação, aprovação, envio e o teste alterado, do mais novo ao mais antigo', async ({ page, epic10 }) => {
  test.setTimeout(epic10.mode === 'real' ? 300_000 : 120_000);
  const copy = await prepareVersion2(page, epic10, `Campanha versões e2e ${suffix()}`, { publish: true });
  await useApiAs(page, copy.apiOrigin, epic10.account('configurator'));
  await changeDraft(page, copy.apiOrigin, copy.id, (definition) => ({ ...definition, settings: { ...definition.settings, error_limit_percent: '6' } }));
  await submitVersion(page, copy.apiOrigin, copy.id, 'Sobe o limite de erros para 6%');
  await useApiAs(page, copy.apiOrigin, epic10.account('approver'));
  await decideVersion(page, copy.apiOrigin, copy.id, 3, 'return', RETURN_REASON);
  await signInAfterApi(page, epic10, copy.apiOrigin, 'auditor');

  await openWorkflowItem(page, copy.name, 'Versões');
  await page.getByRole('button', { name: 'Ver histórico na auditoria', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/audit/configuration\\?entity=workflow&entity_id=${copy.id}$`));
  await expect(page.getByRole('group', { name: 'Filtro por entidade', exact: true })).toContainText('Mostrando só o histórico de');

  const table = page.getByRole('table', { name: 'Eventos de configuração do tenant', exact: true });
  const rows = table.getByRole('rowgroup').last().getByRole('row');
  const approver = epic10.accountName('approver');
  const configurator = epic10.accountName('configurator');
  const expected = [
    ['Versão devolvida', approver],
    ['Versão enviada para revisão', configurator],
    ['Versão publicada', approver],
    ['Versão aprovada', approver],
    ['Versão enviada para revisão', configurator],
    ['Teste alterado', approver],
  ] as const;
  await expect(rows.nth(expected.length - 1)).toBeVisible();
  for (const [index, [event, who]] of expected.entries()) {
    const row = rows.nth(index);
    await expect(row, `evento ${String(index + 1)}`).toContainText(event);
    await expect(row, `quem do evento ${String(index + 1)}`).toContainText(who);
  }

  await rows.nth(expected.length - 1).getByRole('button', { name: /^Ver detalhe: Teste alterado, / }).click();
  const detail = page.getByRole('dialog', { name: 'Teste alterado' });
  await expect(detail).toContainText(T1_JUSTIFICATION);
  await expect(detail).toContainText(T1_NAME);
});

test('o Auditor só lê a versão e os testes; o Configurador envia, mas não decide', async ({ page, epic10 }) => {
  test.setTimeout(epic10.mode === 'real' ? 240_000 : 90_000);
  const copy = await prepareVersion2(page, epic10, `Campanha versões e2e ${suffix()}`);
  await signInAfterApi(page, epic10, copy.apiOrigin, 'auditor');
  const writes: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/v1/') && !path.startsWith('/v1/session') && !['GET', 'OPTIONS'].includes(request.method())) writes.push(`${request.method()} ${path}`);
  });

  await test.step('o Auditor abre a v2 em revisão: os testes e o que muda, sem decidir, simular nem calcular', async () => {
    await openVersion(page, copy.id, 2);
    await expect(testRunPanel(page)).toContainText('passou');
    for (const name of [...DECISIONS, 'Simular']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Calcular', exact: true })).toHaveCount(0);
  });

  await test.step('o Auditor vê os testes sem criar, importar nem alterar', async () => {
    await openWorkflowItem(page, copy.name, 'Testes');
    await expect(page.getByRole('button', { name: `Mais ações para o teste ${T1_NAME}`, exact: true })).toBeVisible();
    for (const name of ['Novo teste', 'Importar testes']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    await openTestMenu(page, T1_NAME);
    await expect(page.getByRole('menuitem', { name: 'Editar', exact: true })).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Escape');
    expect(writes).toEqual([]);
  });

  await switchAccount(page, epic10, 'auditor', 'configurator');

  await test.step('o Configurador, que enviou, vê a v2 sem Aprovar, Devolver nem Publicar', async () => {
    await openVersion(page, copy.id, 2);
    await expect(versionHeading(page, 2)).toBeVisible();
    for (const name of DECISIONS) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  });
});
