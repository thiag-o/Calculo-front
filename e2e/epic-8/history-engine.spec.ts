// Epic 8 · the engine of the simulated API against the hand count (no browser): the batch of February 2026 of the
// "Campanha de referência — histórico" gives, record by record, the values of the table of Contratos (expected.ts), the totals
// of the campaign and the counts of the Múltiplo. The flows of this folder trust the simulated answers because of this test;
// in real mode it is skipped (the backend's acceptance, B207, does the same against its own engine).
import { expect, test } from '@playwright/test';
import { DATA_MONTH, HISTORY_DEFINITION } from './support/campaign';
import { HISTORY_ENGINE } from './support/engine';
import { HISTORY_RECORDS, HISTORY_TOTALS, SCORES_COUNTS } from './support/expected';

const VALUES = { periodo: { start: DATA_MONTH.start, end: DATA_MONTH.end } };

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.metadata?.mode === 'real', 'Confere o motor da API simulada: só no simulado.');
});

test('o lote simulado de fevereiro bate registro a registro com a conta à mão de Contratos', () => {
  expect(HISTORY_ENGINE.analysisOf(HISTORY_DEFINITION).problems).toEqual([]);
  const { records } = HISTORY_ENGINE.runBatch(HISTORY_DEFINITION, VALUES, 'tenant', 'workflow');
  const count = (status: string) => records.filter((record) => record.status === status).length;
  expect([records.length, count('ok'), count('ok_with_warnings'), count('error'), count('ignored'), count('filtered')]).toEqual([
    HISTORY_TOTALS.read,
    HISTORY_TOTALS.ok,
    HISTORY_TOTALS.warnings,
    HISTORY_TOTALS.errors,
    HISTORY_TOTALS.ignored,
    HISTORY_TOTALS.filtered,
  ]);
  for (const expected of HISTORY_RECORDS) {
    const record = records.find((each) => each.recordKey.nota_id === expected.key.nota_id && each.recordKey.item_seq === expected.key.item_seq);
    expect(record?.status, `(${expected.key.nota_id}, ${expected.key.item_seq})`).toBe(expected.status);
    expect(record?.trace?.outputs, `(${expected.key.nota_id}, ${expected.key.item_seq})`).toEqual({
      pontos: expected.pontos,
      elegivel: expected.elegivel,
      ja_pontuou: expected.ja_pontuou,
      pontos_historico: expected.pontos_historico,
      compras_historico: expected.compras_historico,
      pontos_finais: expected.pontos_finais,
    });
  }
  const scores = HISTORY_ENGINE.sourceCounts(HISTORY_DEFINITION, records).find((each) => each.mode === 'multiple');
  expect(scores).toMatchObject({ found: SCORES_COUNTS.found, no_items: SCORES_COUNTS.noItems, item_limit_exceeded: 0, items: 47, max_items: SCORES_COUNTS.max, avg_items: '0.98' });
});
