// The check of the CSV of the period, after the confirmation of a reprocessing, against the backend's `expected_reprocessing.csv`
// (B277, ../backend/docs/campanha-de-referencia.md "Arquivo de referência do reprocessamento"). That file is the expected diff by
// key, not the CSV of the period: one line per key of the diff, in the order of the batch, with the columns `nota_id`, `item_seq`,
// `class`, `pontos_antes` and `pontos_depois`; a missing value is an empty cell (scripts/reference_campaign.py writes `""` for it).
// Pure, so the simulated mode can prove it (e2e/support/simulation-helpers.spec.ts) with texts in the format the backend writes.

/** The columns of the expected file, in the order the backend writes them. */
export const EXPECTED_COLUMNS = ['nota_id', 'item_seq', 'class', 'pontos_antes', 'pontos_depois'] as const;

/** The backend writes the version of the execution in every line of the period (ports.py, `OutputLayout.row`); only the revision is per key. */
const WORKFLOW_VERSION = '2';
/** The revision of each class in this roteiro: the copy is new, so the first delivery is 1 and a changed key goes to 2. */
const REVISION = { changed: '2', equal: '1' } as const;
/** The two `no_match` of product P14, in error in every run of February 2026 (docs/campanha-de-referencia.md, rule 18). */
const FAILED_KEYS = ['5/3', '14/1'] as const;

interface Key {
  nota_id: string;
  item_seq: string;
}

type ExpectedLine = Record<(typeof EXPECTED_COLUMNS)[number], string>;

const keyText = (key: Key) => `${key.nota_id}/${key.item_seq}`;

/** The lines of a CSV as written by the backend (CRLF or LF), the last empty one left out, split in fields (no comma in the data). */
function parse(text: string): string[][] {
  return text.split(/\r?\n/).filter((line) => line !== '').map((line) => line.split(','));
}

/**
 * What is wrong between the CSV of the period (`rows`, by column, as the panel downloads it) and the expected file (`expectedText`).
 * `changedOnScreen` are the keys the test read as changed, with their `pontos` in the v1 (all of them: the campaign's, computed by the
 * epic 7 engine). Empty list: all right.
 * - the header has the five columns;
 * - `changed` and `equal` are in the CSV with `pontos` = `pontos_depois`, the revision of the class (2 and 1) and the version 2 of the
 *   execution (every line has it); `pontos_antes` is the v1's (`equal`: the same as `pontos_depois`);
 * - `failed` are exactly the 5/3 and the 14/1, and are not in the CSV; `new`, `not_in_result` and unknown classes are errors;
 * - the CSV has as many lines as `changed` plus `equal`, with at least one of each;
 * - the `changed` of the file are the ones of the screen.
 */
export function compareWithExpectedReprocessing(
  rows: readonly Record<string, string>[],
  expectedText: string,
  changedOnScreen: readonly { key: Key; before: string }[],
): string[] {
  const problems: string[] = [];
  const [header = [], ...lines] = parse(expectedText);
  const missing = EXPECTED_COLUMNS.filter((column) => !header.includes(column));
  if (missing.length > 0) return [`faltam no esperado do back as colunas: ${missing.join(', ')}`];

  const expected = lines.map((line) => Object.fromEntries(header.map((name, index) => [name, line[index] ?? ''])) as ExpectedLine);
  const periodLine = (key: Key) => rows.find((row) => row.nota_id === key.nota_id && row.item_seq === key.item_seq);
  const changed = expected.filter((line) => line.class === 'changed');
  const equal = expected.filter((line) => line.class === 'equal');
  const failed = expected.filter((line) => line.class === 'failed');
  const before = new Map(changedOnScreen.map((record) => [keyText(record.key), record.before]));

  for (const line of expected) {
    const where = `${keyText(line)} (${line.class})`;
    if (line.class === 'changed' || line.class === 'equal') {
      if (line.pontos_antes === '' || line.pontos_depois === '') problems.push(`${where}: sem pontos_antes ou pontos_depois no esperado`);
      const old = line.class === 'equal' ? line.pontos_depois : before.get(keyText(line));
      if (old !== undefined && line.pontos_antes !== old) problems.push(`${where}: pontos_antes ${line.pontos_antes} no esperado, ${old} na v1`);
      const got = periodLine(line);
      if (!got) {
        problems.push(`${where} não está no CSV do período`);
        continue;
      }
      const revision = REVISION[line.class];
      if (got.pontos !== line.pontos_depois) problems.push(`${where}: pontos ${got.pontos ?? ''} no CSV, ${line.pontos_depois} no esperado`);
      if (got.revision !== revision) problems.push(`${where}: revision ${got.revision ?? ''}, esperada ${revision}`);
      if (got.workflow_version !== WORKFLOW_VERSION) problems.push(`${where}: workflow_version ${got.workflow_version ?? ''}, esperada ${WORKFLOW_VERSION}`);
    } else if (line.class === 'failed') {
      if (periodLine(line)) problems.push(`${where} não deveria estar no CSV do período`);
    } else {
      problems.push(`${keyText(line)}: classe ${line.class === '' ? '(vazia)' : line.class} não existe neste roteiro (só changed, equal e failed)`);
    }
  }

  if (changed.length === 0) problems.push('o esperado não tem nenhuma chave changed');
  if (equal.length === 0) problems.push('o esperado não tem nenhuma chave equal');
  const failedKeys = failed.map(keyText);
  if ([...failedKeys].sort().join(' ') !== [...FAILED_KEYS].sort().join(' ')) {
    problems.push(`as failed do esperado são ${failedKeys.join(' ') || '(nenhuma)'}, e não ${FAILED_KEYS.join(' ')}`);
  }
  if (rows.length !== changed.length + equal.length) {
    problems.push(`o CSV do período tem ${String(rows.length)} linhas e o esperado tem ${String(changed.length + equal.length)} (changed mais equal)`);
  }

  const fileChanged = new Set(changed.map(keyText));
  for (const key of before.keys()) if (!fileChanged.has(key)) problems.push(`${key} muda na tela e não é changed no esperado`);
  for (const key of fileChanged) if (!before.has(key)) problems.push(`${key} é changed no esperado e não muda na tela`);
  return problems;
}
