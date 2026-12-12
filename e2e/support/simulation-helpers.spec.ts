// Helpers of the simulated API of the epic 11 (versions-simulation.ts, reprocessing-simulation.ts). Need no browser or API.
import { expect, test } from '@playwright/test';
import { CORRECTED_FACTORS_COLUMNS, REPEATED_FACTORS, correctedFactorsSheet } from './failures-campaign';
import { readCorrectedSheet } from './reprocessing-simulation';
import { compareWithExpectedReprocessing } from '../epic-11/support/reprocessing-expected';
import { csvRows } from '../epic-6/support/screens';
import { deadlineText } from './versions-simulation';

test.describe('prazo do reprocessamento', () => {
  test('escreve a hora de Brasília em 24 horas, com a meia-noite como 00:00', () => {
    // 2026-02-10T03:00:00Z is 00:00 in Brasília (UTC-3). This Node writes "00:00" with the old `hour12: false` too, so this only
    // guards the result; `hourCycle: 'h23'` is what keeps it so in the engines that write "24:00" with `hour12: false`.
    expect(deadlineText('2026-02-10T03:00:00Z')).toBe('10/02 às 00:00');
    expect(deadlineText('2026-02-10T20:05:00Z')).toBe('10/02 às 17:05');
  });
});

test.describe('arquivo corrigido do "Reprocessar falhas" no simulado', () => {
  const read = (content: string) => readCorrectedSheet(content, CORRECTED_FACTORS_COLUMNS, 'categoria');

  test('o fatores.xlsx corrigido tem as chaves pedidas e uma linha por categoria', () => {
    expect(read(correctedFactorsSheet())).toEqual({ corrected: true });
  });

  test('o arquivo com a categoria repetida segue com o erro', () => {
    const repeated = REPEATED_FACTORS.rows.map((row) => `${String(row.categoria)},${String(row.descricao)},${String(row.fator)}`);
    expect(read(['categoria,descricao,fator', ...repeated].join('\n'))).toEqual({ corrected: false });
  });

  test('recusa o arquivo que não tem as colunas pedidas, dizendo quais faltam', () => {
    expect(read('categoria,descricao\nCIM,Cimento')).toEqual({ missing: ['fator'] });
    expect(read('qualquer coisa')).toEqual({ missing: ['categoria', 'fator'] });
    expect(read('')).toEqual({ missing: ['categoria', 'fator'] });
  });
});

test.describe('o CSV do período contra o expected_reprocessing.csv do back', () => {
  // The texts are in the format the backend writes (OutputLayout.row, CRLF; reprocessing_reference_file_content, LF): headers, order,
  // cells and line breaks come from its code; only the result keys and the run id are made up. The version of the execution (2) is in
  // every line of the period, the equal ones included; only the revision varies by key.
  const RUN = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c02';
  const PERIOD_CSV = [
    'result_key,revision,run_id,workflow_version,status,nota_id,item_seq,pontos,elegivel,_warnings',
    `${'1'.repeat(64)},1,${RUN},2,ok,1,1,23.34,true,`,
    `${'2'.repeat(64)},1,${RUN},2,ok_with_warnings,2,3,0.00,true,no_match|null_result`,
    `${'3'.repeat(64)},2,${RUN},2,ok,7,2,16.43,true,`,
    `${'4'.repeat(64)},2,${RUN},2,ok_with_warnings,8,1,38.50,true,multiple_rows`,
    '',
  ].join('\r\n');
  const EXPECTED = [
    'nota_id,item_seq,class,pontos_antes,pontos_depois',
    '1,1,equal,23.34,23.34',
    '2,3,equal,0.00,0.00',
    '5,3,failed,,',
    '7,2,changed,14.45,16.43',
    '8,1,changed,33.88,38.50',
    '14,1,failed,,',
    '',
  ].join('\n');
  const ON_SCREEN = [
    { key: { nota_id: '7', item_seq: '2' }, before: '14.45' },
    { key: { nota_id: '8', item_seq: '1' }, before: '33.88' },
  ];

  /** The CSV of the period by column, as `csvByColumn` reads it. */
  const rowsOf = (text: string): Record<string, string>[] => {
    const [header = [], ...lines] = csvRows(text);
    return lines.map((line) => Object.fromEntries(header.map((name, index) => [name, line[index] ?? ''])));
  };
  const PERIOD = rowsOf(PERIOD_CSV);
  const compare = (rows = PERIOD, expected = EXPECTED, screen = ON_SCREEN) => compareWithExpectedReprocessing(rows, expected, screen);
  const edit = (key: string, change: Record<string, string>) =>
    PERIOD.map((row) => (`${row.nota_id ?? ''}/${row.item_seq ?? ''}` === key ? { ...row, ...change } : row));

  test('tudo certo: não aponta nada, com o esperado em LF ou em CRLF', () => {
    expect(compare()).toEqual([]);
    expect(compare(PERIOD, EXPECTED.replaceAll('\n', '\r\n'))).toEqual([]);
  });

  test('a versão da execução vem em toda linha: 1 numa equal ou numa changed é erro', () => {
    expect(compare(edit('1/1', { workflow_version: '1' }))).toEqual(['1/1 (equal): workflow_version 1, esperada 2']);
    expect(compare(edit('7/2', { workflow_version: '1' }))).toEqual(['7/2 (changed): workflow_version 1, esperada 2']);
  });

  test('revisão errada, numa equal e numa changed', () => {
    expect(compare(edit('1/1', { revision: '2' }))).toEqual(['1/1 (equal): revision 2, esperada 1']);
    expect(compare(edit('7/2', { revision: '1' }))).toEqual(['7/2 (changed): revision 1, esperada 2']);
  });

  test('pontos diferentes no CSV do período', () => {
    expect(compare(edit('7/2', { pontos: '16.42' }))).toEqual(['7/2 (changed): pontos 16.42 no CSV, 16.43 no esperado']);
    expect(compare(edit('1/1', { pontos: '23.35' }))).toEqual(['1/1 (equal): pontos 23.35 no CSV, 23.34 no esperado']);
  });

  test('pontos_antes do esperado contra a v1: o da tela numa changed, o próprio pontos_depois numa equal', () => {
    expect(compare(PERIOD, EXPECTED.replace('14.45', '14.44'))).toEqual(['7/2 (changed): pontos_antes 14.44 no esperado, 14.45 na v1']);
    expect(compare(PERIOD, EXPECTED.replace('1,1,equal,23.34', '1,1,equal,23.33'))).toEqual(['1/1 (equal): pontos_antes 23.33 no esperado, 23.34 na v1']);
  });

  test('as failed são exatamente a 5/3 e a 14/1', () => {
    expect(compare(PERIOD, EXPECTED.replace('14,1,failed,,\n', ''))).toEqual(['as failed do esperado são 5/3, e não 5/3 14/1']);
    expect(compare(PERIOD, EXPECTED.replace('5,3,failed,,\n', '').replace('14,1,failed,,\n', ''))).toEqual(['as failed do esperado são (nenhuma), e não 5/3 14/1']);
  });

  test('uma failed no CSV do período', () => {
    const rows = [...PERIOD, { nota_id: '5', item_seq: '3', pontos: '', revision: '1', workflow_version: '2' }];
    expect(compare(rows)).toEqual(['5/3 (failed) não deveria estar no CSV do período', 'o CSV do período tem 5 linhas e o esperado tem 4 (changed mais equal)']);
  });

  test('chave que falta no CSV do período, e linha a mais', () => {
    expect(compare(PERIOD.filter((row) => row.nota_id !== '1'))).toEqual(['1/1 (equal) não está no CSV do período', 'o CSV do período tem 3 linhas e o esperado tem 4 (changed mais equal)']);
    const extra = { nota_id: '9', item_seq: '9', pontos: '1.00', revision: '1', workflow_version: '2' };
    expect(compare([...PERIOD, extra])).toEqual(['o CSV do período tem 5 linhas e o esperado tem 4 (changed mais equal)']);
  });

  test('valor vazio no esperado de uma chave entregue não passa por igual ao vazio do CSV', () => {
    const expected = EXPECTED.replace('1,1,equal,23.34,23.34', '1,1,equal,,');
    expect(compare(edit('1/1', { pontos: '' }), expected)).toEqual(['1/1 (equal): sem pontos_antes ou pontos_depois no esperado']);
  });

  test('classe new, not_in_result ou desconhecida falha com a chave', () => {
    expect(compare(PERIOD, EXPECTED.replace('1,1,equal', '1,1,new'))).toEqual([
      '1/1: classe new não existe neste roteiro (só changed, equal e failed)',
      'o CSV do período tem 4 linhas e o esperado tem 3 (changed mais equal)',
    ]);
    expect(compare(PERIOD, EXPECTED.replace('1,1,equal', '1,1,not_in_result'))[0]).toContain('classe not_in_result');
    expect(compare(PERIOD, EXPECTED.replace('1,1,equal', '1,1,mudou'))[0]).toContain('classe mudou');
  });

  test('coluna faltando no esperado, ou esperado vazio, diz as colunas', () => {
    expect(compare(PERIOD, EXPECTED.replace('pontos_antes,', ''))).toEqual(['faltam no esperado do back as colunas: pontos_antes']);
    expect(compare(PERIOD, '')).toEqual(['faltam no esperado do back as colunas: nota_id, item_seq, class, pontos_antes, pontos_depois']);
  });

  test('os changed do arquivo são os da tela, nos dois sentidos', () => {
    expect(compare(PERIOD, EXPECTED, ON_SCREEN.slice(0, 1))).toEqual(['8/1 é changed no esperado e não muda na tela']);
    expect(compare(PERIOD, EXPECTED, [...ON_SCREEN, { key: { nota_id: '1', item_seq: '1' }, before: '23.34' }])).toEqual(['1/1 muda na tela e não é changed no esperado']);
  });

  test('sem nenhuma equal, ou sem nenhuma changed, não passa', () => {
    const onlyChanged = EXPECTED.replace('1,1,equal,23.34,23.34\n', '').replace('2,3,equal,0.00,0.00\n', '');
    expect(compare(PERIOD.filter((row) => row.revision === '2'), onlyChanged)).toEqual(['o esperado não tem nenhuma chave equal']);
    const onlyEqual = EXPECTED.replace('7,2,changed,14.45,16.43\n', '').replace('8,1,changed,33.88,38.50\n', '');
    expect(compare(PERIOD.filter((row) => row.revision === '1'), onlyEqual, [])).toEqual(['o esperado não tem nenhuma chave changed']);
  });
});
