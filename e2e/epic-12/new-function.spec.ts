// Epic 12 · "Novo workflow" with the type Função (global plan, epic 12; brief F221): the Configurador creates a workflow função, the
// editor calls the root Input and Output "Entradas do componente" and "Saídas do componente" and has no parameters; the person
// declares an input, a Calculation and an output, and **Calcular** with the typed input gives the output. The function has no
// records: the Prévia is disabled with the reason and there is no **Executar lote**, **Simular** nor **Agendamentos** (editor,
// Overview and menu). The badge and the filter of the list are in the last test. Both modes (a function created by the test has no
// version and is deleted at the end).
import { suffix } from '../epic-2/support/screens';
import { calculate, choose, editorOf, formulaOf, layers, openUnitRun, properties, shownValue, writeFormula } from '../epic-4/support/screens';
import { trackCreatedWorkflow } from '../epic-5/support/created-workflows';
import { previewPanel } from '../epic-5/support/screens';
import { menuLink } from '../epic-10/support/screens';
import { signIn } from '../support/screens';
import { expect, test } from './support/fixtures';

/** The layer of the root Output: a new function has no output yet, so the backend gives it the problem and the layer says "1 problema". */
const OUTPUTS_LAYER = /^Saídas do componente( \d+ problemas?)?$/;

test('o Configurador cria um workflow função, declara a entrada e a saída e calcula; sem prévia, lote, simulação nem agendamento', async ({ page, epic12 }) => {
  test.setTimeout(epic12.mode === 'real' ? 120_000 : 60_000);
  const name = `Dobro e2e ${suffix()}`;
  await signIn(page, epic12.account('configurator'));
  let id = '';

  await test.step('o Novo workflow tem o tipo; a função abre o editor, que chama a entrada e a saída de componente', async () => {
    await page.getByRole('link', { name: 'Workflows', exact: true }).click();
    await page.getByRole('button', { name: 'Novo workflow', exact: true }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Novo workflow' });
    await dialog.getByRole('textbox', { name: 'Nome', exact: true }).fill(name);
    const kind = dialog.getByRole('radiogroup', { name: 'Tipo' });
    await expect(kind.getByRole('radio', { name: 'Lote' })).toBeChecked();
    await kind.getByRole('radio', { name: 'Função' }).click();
    await expect(kind.getByRole('radio', { name: 'Função' })).toBeChecked();
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/v1/workflows'),
      dialog.getByRole('button', { name: 'Salvar', exact: true }).click(),
    ]);
    expect(response.status(), 'criar o workflow função').toBe(201);
    const created = (await response.json()) as { id: string; kind: string };
    expect(created.kind).toBe('function');
    id = created.id;
    trackCreatedWorkflow(page, new URL(response.url()).origin, id);
    // A function opens the editor at once (D231); a batch workflow lands on its Overview.
    await expect(page).toHaveURL(new RegExp(`/workflows/${id}/editor$`));
    await expect(editorOf(page, name)).toBeVisible();
    await expect(layers(page).getByRole('treeitem', { name: 'Entradas do componente', exact: true })).toBeVisible();
    await expect(layers(page).getByRole('treeitem', { name: OUTPUTS_LAYER })).toBeVisible();
    await expect(layers(page).getByRole('treeitem', { name: /^Parâmetros/ })).toHaveCount(0);
  });

  await test.step('declara a entrada valor, o cálculo dobro e a saída dobro', async () => {
    await layers(page).getByRole('treeitem', { name: 'Entradas do componente', exact: true }).click();
    await properties(page).getByRole('button', { name: 'Incluir entrada', exact: true }).first().click();
    const input = properties(page).getByRole('list', { name: 'Entradas declaradas' }).getByRole('listitem').last();
    await input.getByRole('textbox', { name: /^Nome \(/ }).fill('valor');
    await expect(properties(page).getByRole('group', { name: 'Entrada valor', exact: true })).toBeVisible();

    await page.getByRole('toolbar', { name: 'Incluir bloco' }).getByRole('button', { name: 'Cálculo', exact: true }).click();
    const block = properties(page).getByRole('region', { name: 'Cálculo' });
    await block.getByRole('textbox', { name: /^Nome do bloco/ }).fill('Dobro');
    await writeFormula(page, formulaOf(page, 'Dobro'), 'valor * 2');
    await block.getByRole('textbox', { name: /^Nome da variável/ }).fill('dobro');

    await layers(page).getByRole('treeitem', { name: OUTPUTS_LAYER }).click();
    await properties(page).getByRole('button', { name: 'Incluir campo', exact: true }).first().click();
    const field = properties(page).getByRole('list', { name: 'Campos de saída' }).getByRole('listitem').last();
    await choose(page, field.getByRole('combobox', { name: /^Variável/ }), 'dobro');
    await field.getByRole('textbox', { name: /^Nome/ }).fill('dobro');
  });

  await test.step('Calcular com a entrada digitada dá a saída; a Prévia fica desabilitada com o motivo', async () => {
    const form = await openUnitRun(page);
    await form.getByRole('textbox', { name: 'valor', exact: true }).fill('5');
    expect((await calculate(page, form)).status(), 'calcular').toBe(200);
    await expect(shownValue(form.getByRole('region', { name: 'Saídas' }), 'dobro')).toHaveText('10,00');

    await page.getByRole('tablist', { name: 'Painel inferior' }).getByRole('tab', { name: 'Prévia' }).click();
    const preview = previewPanel(page);
    await expect(preview.getByRole('button', { name: 'Rodar prévia', exact: true })).toBeDisabled();
    await expect(preview.getByText('Um workflow função não tem fonte de registros. Use Calcular com as entradas.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Executar lote|Simular/ })).toHaveCount(0);
  });

  await test.step('na Visão geral e no menu da função não há Executar lote, Simular nem Agendamentos', async () => {
    await page.goto(`/workflows/${id}`);
    await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Interface' })).toBeVisible();
    await expect(menuLink(page, 'Versões')).toBeVisible();
    await expect(page.getByRole('button', { name: /^(Executar lote|Simular)/ })).toHaveCount(0);
    await expect(menuLink(page, 'Simular')).toHaveCount(0);
    await expect(menuLink(page, 'Agendamentos')).toHaveCount(0);
  });

  await test.step('na lista, a função leva o badge "Função" e o filtro por tipo a mostra, sem os de lote', async () => {
    await page.getByRole('link', { name: 'Workflows', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Filtrar por nome' }).fill(name);
    const cards = page.getByRole('list', { name: 'Workflows' });
    const card = cards.getByRole('listitem').filter({ has: page.getByRole('button', { name, exact: true }) });
    await expect(card).toContainText('Função');
    const kind = page.getByRole('radiogroup', { name: 'Filtrar por tipo' });
    await kind.getByRole('radio', { name: 'Lote' }).click();
    await expect(page.getByText(`Nenhum workflow de tipo Lote com “${name}” no nome.`)).toBeVisible();
    await kind.getByRole('radio', { name: 'Função' }).click();
    await expect(card).toBeVisible();
  });
});
