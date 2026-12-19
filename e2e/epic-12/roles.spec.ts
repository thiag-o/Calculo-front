// Epic 12 · roteiro 14 (global plan): the Auditor sees the function, its Interface, "Usado em" and the component in the editor, without
// Componentizar, Inserir componente nor Atualizar para a v2, and writes nothing (the Configurador does those, the Aprovador approves
// the version of the function, covered by publish-and-calculate and new-version). On a copy with a v2 of the function published.
import { suffix } from '../epic-2/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import { expect, test } from './support/fixtures';
import { GROUP_NAME, instanceNode, insertComponentButton, newVersionNotice, preparePublishedPair, publishFunctionV2 } from './support/screens';

test('o Auditor vê a função, a Interface, o Usado em e o componente no editor, sem Componentizar, Inserir componente nem Atualizar para a v2', async ({ page, epic12 }) => {
  test.setTimeout(epic12.mode === 'real' ? 600_000 : 180_000);
  const { copy, made } = await preparePublishedPair(page, epic12, `Campanha papéis e2e ${suffix()}`);
  await publishFunctionV2(page, epic12, copy.apiOrigin, made.functionId);
  await signInAfterApi(page, epic12, copy.apiOrigin, 'auditor');
  const writes: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    // The editor runs the tests of the draft by itself: a calculation, nothing is saved.
    if (path.startsWith('/v1/') && !path.startsWith('/v1/session') && !path.endsWith('/draft/test-runs') && !['GET', 'OPTIONS'].includes(request.method())) writes.push(`${request.method()} ${path}`);
  });

  await test.step('a Visão geral da função: Interface e Usado em', async () => {
    await page.goto(`/workflows/${made.functionId}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Interface', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Usado em', exact: true }).getByRole('row').filter({ hasText: copy.name })).toBeVisible();
  });

  await test.step('o editor da cópia mostra o componente e a versão nova, sem agir', async () => {
    await page.goto(`/workflows/${copy.id}/editor`);
    await expect(instanceNode(page)).toBeVisible();
    await instanceNode(page).click();
    await expect(newVersionNotice(page).getByText(new RegExp(`^Há uma versão nova de ${made.functionName}: v2`))).toBeVisible();
    await expect(page.getByRole('button', { name: 'Atualizar para a v2', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Simular com a v2', exact: true })).toHaveCount(0);
    await expect(insertComponentButton(page)).toHaveCount(0);
  });

  await test.step('o grupo não ganha Componentizar', async () => {
    await expect(page.getByRole('button', { name: 'Componentizar', exact: true })).toHaveCount(0);
    expect(writes).toEqual([]);
    expect(GROUP_NAME).toBeTruthy();
  });
});
