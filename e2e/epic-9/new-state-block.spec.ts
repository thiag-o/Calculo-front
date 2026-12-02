// Epic 9 · a new Estado block with a new state by key (fluxo 2 of the epic, E9-22 and E9-23), on a copy of the "Campanha de
// referência": "Estado" in the bar of the canvas opens "Novo bloco de Estado"; "Novo estado…" creates the state "por chave"
// (`cliente_id`, Inteiro) with the fixed initial value 200,00 (`POST /v1/workflows/{id}/states` with `"200.00"`); the block is
// born with the key already linked to the variable `cliente_id` and the output `{id}_depois`. The autocomplete offers `estado`
// only in the rule and `estado_antes` only in the outputs; `estado_antes` written in the rule is the problem
// `state_symbol_not_allowed`, with the contract's text, and the right rule clears it. Both modes.
import { suffix } from '../epic-2/support/screens';
import { draftSaved, properties, writeFormula } from '../epic-4/support/screens';
import { escape, openEditor } from '../epic-5/support/screens';
import { copyAsAdmin, openWorkflow } from '../epic-7/support/screens';
import type { Schemas } from '../support/contract';
import { CAMPAIGN_WORKFLOW, RULE } from './support/campaign';
import { expect, test } from './support/fixtures';
import { canvasToolbar, ruleField, stateBlock, stateLayer, suggestion, suggestions } from './support/screens';

const NOT_ALLOWED = 'Na regra de atualização, use estado. Nas saídas, use estado_antes e estado_depois.';

test('o bloco de Estado com um estado novo por chave, o autocomplete de cada campo e o estado_antes na regra', async ({ page, epic9 }) => {
  test.setTimeout(epic9.mode === 'real' ? 240_000 : 90_000);
  const id = suffix();
  const name = `Campanha teto novo e2e ${id}`;
  const stateName = `Teto novo ${id}`;
  await copyAsAdmin(page, epic9, CAMPAIGN_WORKFLOW, name);
  await openWorkflow(page, name);
  await openEditor(page, name);

  await test.step('Estado na barra abre o bloco novo, e Novo estado… cria o estado por chave, fixo em 200,00', async () => {
    await canvasToolbar(page).getByRole('button', { name: 'Estado', exact: true }).click();
    const block = page.getByRole('dialog', { name: 'Novo bloco de Estado' });
    await expect(block.getByRole('button', { name: 'Criar bloco', exact: true })).toHaveAttribute('aria-disabled', 'true');
    await block.getByRole('combobox', { name: 'Estado', exact: true }).click();
    await page.getByRole('option', { name: 'Novo estado…', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Novo estado' });
    await dialog.getByRole('textbox', { name: 'Nome', exact: true }).fill(stateName);
    await dialog.getByRole('radiogroup', { name: 'Chave', exact: true }).getByRole('radio', { name: 'Por chave', exact: true }).click();
    await dialog.getByRole('textbox', { name: 'Nome da parte (parte 1)', exact: true }).fill('cliente_id');
    await dialog.getByRole('combobox', { name: /Tipo da parte \(parte 1\)/ }).click();
    await page.getByRole('option', { name: 'Inteiro', exact: true }).click();
    await expect(dialog).toContainText('O valor inicial só vale enquanto o estado (ou a chave) ainda não tem valor.');
    await dialog.getByRole('textbox', { name: 'Valor', exact: true }).fill('200,00');
    const [created] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'POST' && /^\/v1\/workflows\/[^/]+\/states$/.test(new URL(r.url()).pathname)),
      dialog.getByRole('button', { name: 'Salvar', exact: true }).click(),
    ]);
    expect(created.status(), 'criar o estado').toBe(201);
    expect(created.request().postDataJSON()).toMatchObject({
      name: stateName,
      value_type: 'decimal',
      scale: 2,
      key: [{ name: 'cliente_id', type: 'integer', scale: null }],
      initial_value: { kind: 'fixed', value: '200.00' },
    } satisfies Partial<Schemas['NewState']>);
    await expect(dialog).toHaveCount(0);
    const saved = draftSaved(page, (definition) => definition.root.nodes.some((node) => node.type === 'state'));
    await block.getByRole('button', { name: 'Criar bloco', exact: true }).click();
    await expect(block).toHaveCount(0);
    const node = ((await saved).request().postDataJSON() as { definition: Schemas['WorkflowDefinition'] }).definition.root.nodes.find((each) => each.type === 'state');
    // The key is linked by itself to the visible variable with the name and the type of the part.
    expect(node).toMatchObject({ type: 'state', name: stateName, key: [{ part: 'cliente_id', variable: 'cliente_id' }], update: '' });
    await expect(stateBlock(page, stateName)).toBeVisible();
    await expect(stateLayer(page, stateName)).toBeVisible();
  });

  await test.step('o autocomplete oferece estado só na regra, e estado_antes só nas saídas', async () => {
    const rule = ruleField(page, stateName);
    await writeFormula(page, rule, 'est');
    await page.keyboard.press('Control+Space');
    await expect(suggestion(page, 'estado')).toBeVisible();
    await expect(suggestion(page, 'estado_antes')).toHaveCount(0);
    await expect(suggestion(page, 'estado_depois')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(suggestions(page)).toBeHidden();

    const output = properties(page).getByRole('group', { name: /^Saída / }).first();
    const formula = output.getByRole('textbox', { name: /^Fórmula de / });
    await writeFormula(page, formula, 'est');
    await page.keyboard.press('Control+Space');
    await expect(suggestion(page, 'estado_antes')).toBeVisible();
    await expect(suggestion(page, 'estado_depois')).toBeVisible();
    await expect(suggestions(page).getByLabel(new RegExp(`^${escape('estado')} (?!_)`))).toHaveCount(0);
    await page.keyboard.press('Escape');
    // The default output of the block (E9-22) comes back as it was.
    await writeFormula(page, formula, 'estado_depois');
  });

  await test.step('estado_antes na regra é um problema; a regra certa o tira', async () => {
    const rule = ruleField(page, stateName);
    const wrong = draftSaved(page, (definition) => JSON.stringify(definition).includes('estado_antes - MÍN'));
    await writeFormula(page, rule, 'estado_antes - MÍN(pontos, estado_antes)');
    await wrong;
    await expect(properties(page)).toContainText(NOT_ALLOWED);
    const right = draftSaved(page, (definition) => JSON.stringify(definition).includes(RULE));
    await writeFormula(page, rule, RULE);
    await right;
    await expect(properties(page)).not.toContainText(NOT_ALLOWED);
  });
});
