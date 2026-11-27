// Epic 8 · "Executar lote" on the "Campanha de referência — histórico" with February 2026 (fluxo 4, roteiro 6): the run ends
// "Com erros" with 58 read, 44 ok, 4 with warnings, 2 with an error, 6 ignored and 2 filtered (the same as the campaign);
// "Fontes" shows the Múltiplo with the counts of the preview (29 with items, 19 without, an average of 0,98, a maximum of
// 2); and the CSV brings the four new columns with the values calculated by hand. Both modes: in real mode an earlier run of
// the same scope is confirmed (E7-6).
import { openOverview } from '../epic-4/support/screens';
import { csvRows, downloadCsv, total } from '../epic-6/support/screens';
import { executionPanel, expectStatus, finishRun, openTriggerFor, sourcesSection, triggerConfirmingOverlap } from '../epic-7/support/screens';
import { signIn } from '../support/screens';
import { HISTORY_BLOCKS, HISTORY_OUTPUTS, HISTORY_WORKFLOW } from './support/campaign';
import { HISTORY_RECORDS, HISTORY_TOTALS, SCORES_COUNTS } from './support/expected';
import { expect, test } from './support/fixtures';

const CSV_HEADER = ['result_key', 'revision', 'run_id', 'workflow_version', 'status', 'nota_id', 'item_seq', 'pontos', 'elegivel', ...HISTORY_OUTPUTS, '_warnings'];

test('o lote de fevereiro termina com as contagens do Múltiplo nas Fontes e o CSV traz as colunas novas', async ({ page, epic8 }) => {
  test.setTimeout(epic8.mode === 'real' ? 300_000 : 90_000);
  await signIn(page, epic8.account('admin'));
  await openOverview(page, HISTORY_WORKFLOW);
  await openTriggerFor(page);
  const execution = await triggerConfirmingOverlap(page);
  expect(execution.trace_level).toBe('standard');
  const panel = executionPanel(page, HISTORY_WORKFLOW);
  finishRun(epic8);
  await expectStatus(page, epic8, panel, 'Com erros');

  await test.step('os totais são os da campanha: o histórico não muda o status de nenhum registro', async () => {
    await expect(total(page, 'Lidos')).toHaveText(String(HISTORY_TOTALS.read));
    await expect(total(page, 'Ok')).toHaveText(String(HISTORY_TOTALS.ok));
    await expect(total(page, 'Com avisos')).toHaveText(String(HISTORY_TOTALS.warnings));
    await expect(total(page, 'Com erro')).toHaveText(String(HISTORY_TOTALS.errors));
    await expect(total(page, 'Ignorados')).toHaveText(String(HISTORY_TOTALS.ignored));
    await expect(total(page, 'Filtrados')).toHaveText(String(HISTORY_TOTALS.filtered));
  });

  await test.step('Fontes: o Múltiplo com as mesmas contagens da Prévia', async () => {
    const counts = sourcesSection(page).getByRole('list', { name: `Contagens de ${HISTORY_BLOCKS.scores}`, exact: true });
    await expect(counts).toContainText(`${SCORES_COUNTS.found} com itens`);
    await expect(counts).toContainText(`${SCORES_COUNTS.noItems} sem itens`);
    await expect(counts).toContainText(`${SCORES_COUNTS.overLimit} acima do limite`);
    await expect(counts).toContainText(`média de ${SCORES_COUNTS.average} item por registro`);
    await expect(counts).toContainText(`máximo de ${SCORES_COUNTS.max}`);
    await expect(sourcesSection(page)).toContainText('Múltiplo');
  });

  await test.step('o CSV traz os 48 registros calculados com as quatro colunas do histórico', async () => {
    const { text } = await downloadCsv(page, panel);
    const [header, ...rows] = csvRows(text);
    expect(header).toEqual(CSV_HEADER);
    expect(rows).toHaveLength(HISTORY_RECORDS.length);
    for (const expected of HISTORY_RECORDS) {
      const row = rows.find((each) => each[5] === expected.key.nota_id && each[6] === expected.key.item_seq);
      expect(row?.slice(4, 13), `a linha de (${expected.key.nota_id}, ${expected.key.item_seq})`).toEqual([
        expected.status,
        expected.key.nota_id,
        expected.key.item_seq,
        expected.pontos,
        String(expected.elegivel),
        String(expected.ja_pontuou),
        expected.pontos_historico,
        expected.compras_historico,
        expected.pontos_finais,
      ]);
    }
  });
});
