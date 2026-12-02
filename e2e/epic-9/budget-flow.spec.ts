// Epic 9 · the budget running out in the right order, the adjustment and the cascade (fluxos "orçamento se esgotando na ordem
// certa" and "ajuste manual no extrato"; backend plan, Contratos, the lines after "Resultado esperado"), on a copy of the
// "Campanha de referência — orçamento" with a new state of its own, from `campanha.campanhas` (1.000,00):
// 1. "Executar lote" of February: the phase "Aplicação do estado"; the section Estado "1.000,00 → 0,00 · 48 registros · versão
//    49"; the CSV with (10, 2) 29.95 and (9, 2) 3.03 / 61.74;
// 2. Estados: 0,00 · versão 49; the statement with 49 lines, the v27 "(10, 2) · 29,95 → 0,00" and the v1 "Valor inicial";
// 3. "Ajustar valor" to 500,00 (v50): disabled without a reason ("Escreva o motivo."), then sent;
// 4. the same period again, confirming the overlap: (6, 1) gets 59.92 and the value goes back to 0,00 at version 98;
// 5. "Simular cascata" from the first run with 2.000,00: 3 steps and "O valor atual já é o da simulação."; from the second
//    run with 2.500,00: "48 mudam", the proposal 585,60, "Ajustar valor" already filled and the line "Ajuste pela cascata".
// Both modes.
import { suffix } from '../epic-2/support/screens';
import type { Schemas } from '../support/contract';
import { BUDGET_WORKFLOW } from './support/campaign';
import { ADJUSTMENT, BUDGET_FIRST_RUN, BUDGET_SECOND_RUN, CASCADES, stateRecord } from './support/expected';
import { expect, test } from './support/fixtures';
import {
  adjustDialog,
  cascadeResult,
  cascadeSteps,
  copyWithNewState,
  csvByColumn,
  csvLine,
  currentValueBox,
  expectCascadeDone,
  expectStatus,
  openStates,
  phase,
  sendAdjustment,
  simulateCascade,
  stateRow,
  stateSection,
  statementLine,
  statementRows,
  submitAdjustment,
  triggerBatch,
} from './support/screens';

/** A number of the API ("976.66") as the screen writes it ("976,66"). */
const brazilian = (value: string) => Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

test('o orçamento se esgota na ordem, é ajustado, roda de novo e a cascata propõe o ajuste', async ({ page, epic9 }) => {
  test.setTimeout(epic9.mode === 'real' ? 600_000 : 180_000);
  const id = suffix();
  const name = `Campanha orçamento lote e2e ${id}`;
  const stateName = `Orçamento lote ${id}`;
  await copyWithNewState(page, epic9, BUDGET_WORKFLOW, name, stateName);

  await test.step('Executar lote de fevereiro: a aplicação do estado, a seção Estado e o CSV', async () => {
    const { execution, panel } = await triggerBatch(page, name);
    if (epic9.mode === 'simulated') {
      // The application on screen: the phase in progress and the values still provisional.
      epic9.advance(execution.id, 'applying_state');
      await expect(phase(page, 'Aplicação do estado')).toContainText('em andamento');
      await expect(stateSection(page)).toContainText('provisório');
    }
    epic9.worker?.finish(execution.id);
    await expectStatus(epic9, panel, 'Com erros');
    await expect(phase(page, 'Aplicação do estado')).toContainText('concluída');
    await expect(stateSection(page)).toContainText(
      `${stateName} · ${brazilian(BUDGET_FIRST_RUN.before)} → ${brazilian(BUDGET_FIRST_RUN.after)} · ${BUDGET_FIRST_RUN.records} registros · versão ${BUDGET_FIRST_RUN.version}`,
    );
    const rows = await csvByColumn(page, panel);
    expect(rows).toHaveLength(BUDGET_FIRST_RUN.records);
    expect(csvLine(rows, { nota_id: '10', item_seq: '2' })?.pontos_concedidos, '(10, 2): o orçamento acaba').toBe(stateRecord('10', '2').pontos_concedidos);
    expect(csvLine(rows, { nota_id: '9', item_seq: '2' })).toMatchObject({ pontos_concedidos: '3.03', orcamento_restante: '61.74' });
  });

  await test.step('Estados: 0,00 na versão 49, e o extrato com 49 linhas', async () => {
    await openStates(page);
    await expect(stateRow(page, stateName)).toContainText(`${brazilian(BUDGET_FIRST_RUN.after)}`);
    await expect(stateRow(page, stateName)).toContainText(`versão ${BUDGET_FIRST_RUN.version}`);
    await stateRow(page, stateName).getByRole('button', { name: stateName, exact: true }).click();
    await expect(currentValueBox(page)).toContainText(brazilian(BUDGET_FIRST_RUN.after));
    await expect(currentValueBox(page)).toContainText(`versão ${BUDGET_FIRST_RUN.version}`);
    await expect(statementRows(page)).toHaveCount(BUDGET_FIRST_RUN.lines);
    const v27 = statementLine(page, 27);
    await expect(v27).toContainText('(10, 2)');
    await expect(v27.getByRole('cell')).toContainText(['29,95', '0,00']);
    await expect(statementLine(page, 1)).toContainText('Valor inicial');
  });

  await test.step('Ajustar valor para 500,00: sem motivo fica desabilitado; com o motivo, a versão 50', async () => {
    await currentValueBox(page).getByRole('button', { name: 'Ajustar valor', exact: true }).click();
    const dialog = adjustDialog(page);
    await dialog.getByRole('textbox', { name: 'Novo valor', exact: true }).fill(brazilian(ADJUSTMENT.value));
    await expect(dialog.getByRole('button', { name: 'Ajustar valor', exact: true })).toHaveAttribute('aria-disabled', 'true');
    await expect(dialog).toContainText('Escreva o motivo.');
    const response = await sendAdjustment(page, brazilian(ADJUSTMENT.value), ADJUSTMENT.reason);
    expect(response.status(), 'ajustar o valor').toBe(201);
    expect(response.request().postDataJSON()).toEqual({
      key: null,
      expected_version: BUDGET_FIRST_RUN.version,
      value: ADJUSTMENT.value,
      reason: ADJUSTMENT.reason,
      cascade_simulation_id: null,
    } satisfies Schemas['NewStateAdjustment']);
    await expect(dialog).toHaveCount(0);
    await expect(currentValueBox(page)).toContainText(brazilian(ADJUSTMENT.value));
    await expect(currentValueBox(page)).toContainText(`versão ${ADJUSTMENT.version}`);
    await expect(statementLine(page, ADJUSTMENT.version)).toContainText(ADJUSTMENT.reason);
  });

  await test.step('o mesmo período de novo, confirmando a sobreposição: (6, 1) recebe 59,92 e o valor volta a 0,00 na versão 98', async () => {
    const { execution, panel } = await triggerBatch(page, name);
    expect(execution.overlap_of, 'a segunda execução confirma a sobreposição').not.toBeNull();
    epic9.worker?.finish(execution.id);
    await expectStatus(epic9, panel, 'Com erros');
    await expect(stateSection(page)).toContainText(
      `${stateName} · ${brazilian(BUDGET_SECOND_RUN.before)} → ${brazilian(BUDGET_SECOND_RUN.after)} · 48 registros · versão ${BUDGET_SECOND_RUN.version}`,
    );
    const rows = await csvByColumn(page, panel);
    const { key, granted } = BUDGET_SECOND_RUN.lastRecordGranted;
    expect(csvLine(rows, key)?.pontos_concedidos, '(6, 1) recebe o resto do orçamento').toBe(granted);
    await stateSection(page).getByRole('button', { name: 'Abrir estado', exact: true }).click();
    await expect(currentValueBox(page)).toContainText(brazilian(BUDGET_SECOND_RUN.after));
    await expect(currentValueBox(page)).toContainText(`versão ${BUDGET_SECOND_RUN.version}`);
  });

  await test.step('Simular cascata da primeira execução com 2.000,00: 3 passos, e o valor atual já é o da simulação', async () => {
    const response = await simulateCascade(page, new RegExp(`${brazilian(BUDGET_FIRST_RUN.before).replace('.', '\\.')} → 0,00$`), brazilian(CASCADES.fromFirst.before));
    expect(response.status(), 'simular a cascata').toBe(202);
    await expectCascadeDone(page, epic9);
    await expect(cascadeSteps(page)).toHaveCount(CASCADES.fromFirst.steps);
    await expect(cascadeSteps(page).nth(1)).toContainText(`+${brazilian(ADJUSTMENT.value)}`);
    await expect(cascadeResult(page)).toContainText('O valor atual já é o da simulação.');
    await expect(cascadeResult(page).getByRole('button', { name: 'Ajustar valor', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Voltar para o estado', exact: true }).click();
  });

  await test.step('Simular cascata da segunda execução com 2.500,00: 48 mudam, a proposta de 585,60 e o ajuste pela cascata', async () => {
    const response = await simulateCascade(page, new RegExp(`${brazilian(BUDGET_SECOND_RUN.before)} → 0,00$`), brazilian(CASCADES.fromSecond.before));
    expect(response.status(), 'simular a cascata').toBe(202);
    await expectCascadeDone(page, epic9);
    await expect(cascadeSteps(page)).toHaveCount(CASCADES.fromSecond.steps);
    await expect(cascadeSteps(page).first()).toContainText(`${CASCADES.fromSecond.changed} mudam · 0 iguais`);
    await expect(cascadeSteps(page).first()).toContainText(`simulado ${brazilian(CASCADES.fromSecond.before)} → ${brazilian(CASCADES.fromSecond.final)}`);
    const final = brazilian(CASCADES.fromSecond.final);
    await expect(cascadeResult(page)).toContainText(`Valor atual 0,00 · pela simulação ${final} · diferença +${final}`);
    await cascadeResult(page).getByRole('button', { name: 'Ajustar valor', exact: true }).click();
    const dialog = adjustDialog(page);
    await expect(dialog.getByRole('textbox', { name: 'Novo valor', exact: true })).toHaveValue(final);
    await expect(dialog.getByRole('textbox', { name: 'Motivo', exact: true })).toHaveValue(/^Correção pela simulação de cascata de \d{2}\/\d{2}\/\d{4}\.$/);
    const adjusted = await submitAdjustment(page);
    expect(adjusted.status(), 'ajustar pela proposta').toBe(201);
    const sent = adjusted.request().postDataJSON() as Schemas['NewStateAdjustment'];
    expect(sent).toMatchObject({ key: null, expected_version: BUDGET_SECOND_RUN.version, value: CASCADES.fromSecond.final });
    expect(sent.cascade_simulation_id, 'o ajuste diz de qual simulação veio').toEqual(expect.any(String));
    await expect(page.getByRole('heading', { level: 1, name: stateName, exact: true })).toBeVisible();
    await expect(currentValueBox(page)).toContainText(final);
    await expect(statementLine(page, BUDGET_SECOND_RUN.version + 1)).toContainText('Ajuste pela cascata');
  });
});
