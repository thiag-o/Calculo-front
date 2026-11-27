// The expected results of the "Campanha de referência — histórico" with the period of February 2026, calculated by hand in
// the backend plan (Contratos, "Campanha de referência — histórico", the tables "Por cliente" and "Resultado esperado por
// registro"), the same for both modes. The backend's acceptance (B207, `tests/reference_campaign/expected_history.py`)
// calculates them again without looking at these tables.
//
// The reference file: in real mode the backend's `tests/fixtures/reference_campaign/expected_history.csv` (B206, B207), read
// from FLUXO_BACKEND_DIR (or ../backend); in simulated mode the same columns written from the table below, with the 10 records
// without output (2 errors, 6 ignored, 2 filtered) with the status of the campaign of epic 6 (checked by hand in epic 5).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { E2EMode } from '../../support/fixtures';
import { runBatch } from '../../epic-6/support/engine';
import { CAMPAIGN_DEFINITION_6 } from '../../epic-6/support/campaign';
import { writeCsv } from '../../epic-7/support/reference-file';
import { DATA_MONTH } from './campaign';

/** The name of the reference file of the history (the backend's file name). */
export const HISTORY_FILE_NAME = 'expected_history.csv';

/** One calculated record of the history: the key, the outputs (as the API writes them) and the status. */
export interface HistoryRecord {
  key: { nota_id: string; item_seq: string };
  pontos: string;
  elegivel: boolean;
  ja_pontuou: boolean;
  pontos_finais: string;
  pontos_historico: string;
  compras_historico: string;
  status: 'ok' | 'ok_with_warnings';
}

type Row = [nota: string, item: string, pontos: string, elegivel: boolean, jaPontuou: boolean, finais: string, historico: string, compras: string];

/** The 48 records `ok` and `ok_with_warnings` of February 2026 (Contratos, "Resultado esperado por registro"). */
const ROWS: readonly Row[] = [
  ['1', '1', '23.34', true, true, '28.34', '20.00', '2'],
  ['1', '2', '57.80', true, true, '62.80', '20.00', '2'],
  ['1', '3', '13.14', true, true, '18.14', '20.00', '2'],
  ['2', '1', '5.50', true, true, '10.50', '6.00', '1'],
  ['2', '2', '0.00', false, true, '0.00', '6.00', '1'],
  ['2', '3', '0.00', true, true, '5.00', '6.00', '1'],
  ['3', '1', '125.97', true, false, '125.97', '0.00', '0'],
  ['3', '3', '13.55', true, false, '13.55', '0.00', '0'],
  ['4', '1', '32.96', true, true, '37.96', '20.00', '2'],
  ['4', '2', '38.85', true, true, '43.85', '20.00', '2'],
  ['4', '3', '5.08', true, true, '10.08', '20.00', '2'],
  ['5', '1', '7.19', true, false, '7.19', '0.00', '1'],
  ['5', '2', '116.70', true, false, '116.70', '0.00', '1'],
  ['6', '1', '150.00', true, true, '150.00', '6.00', '2'],
  ['6', '3', '16.72', true, true, '21.72', '6.00', '2'],
  ['7', '1', '17.12', true, false, '17.12', '0.00', '0'],
  ['7', '2', '14.45', true, false, '14.45', '0.00', '0'],
  ['7', '3', '7.13', true, false, '7.13', '0.00', '0'],
  ['8', '1', '33.88', true, true, '38.88', '6.00', '1'],
  ['8', '2', '121.97', true, true, '126.97', '6.00', '1'],
  ['8', '3', '7.91', true, true, '12.91', '6.00', '1'],
  ['9', '1', '125.97', true, true, '130.97', '1.11', '2'],
  ['9', '2', '3.03', true, true, '8.03', '1.11', '2'],
  ['9', '3', '0.00', false, true, '0.00', '1.11', '2'],
  ['10', '1', '31.79', true, false, '31.79', '0.00', '0'],
  ['10', '2', '45.68', true, false, '45.68', '0.00', '0'],
  ['10', '3', '36.26', true, false, '36.26', '0.00', '0'],
  ['11', '1', '7.46', true, false, '7.46', '0.00', '0'],
  ['11', '2', '2.15', true, false, '2.15', '0.00', '0'],
  ['11', '3', '98.55', true, false, '98.55', '0.00', '0'],
  ['12', '1', '0.00', true, false, '0.00', '0.00', '0'],
  ['12', '2', '14.38', true, false, '14.38', '0.00', '0'],
  ['12', '3', '16.50', true, false, '16.50', '0.00', '0'],
  ['13', '1', '27.99', true, false, '27.99', '0.00', '1'],
  ['13', '2', '19.43', true, false, '19.43', '0.00', '1'],
  ['13', '3', '2.54', true, false, '2.54', '0.00', '1'],
  ['14', '2', '150.00', true, true, '150.00', '6.00', '2'],
  ['14', '3', '9.73', true, true, '14.73', '6.00', '2'],
  ['15', '1', '26.28', true, false, '26.28', '0.00', '0'],
  ['15', '2', '15.40', true, false, '15.40', '0.00', '0'],
  ['15', '3', '2.79', true, false, '2.79', '0.00', '0'],
  ['16', '1', '1.38', true, true, '6.38', '1.11', '2'],
  ['16', '2', '20.33', true, true, '25.33', '1.11', '2'],
  ['17', '1', '129.45', true, true, '134.45', '20.00', '2'],
  ['17', '2', '148.32', true, true, '150.00', '20.00', '2'],
  ['17', '3', '12.95', true, true, '17.95', '20.00', '2'],
  ['20', '1', '6.78', true, false, '6.78', '0.00', '0'],
  ['20', '3', '150.00', true, false, '150.00', '0.00', '0'],
];

/** The 4 records with warnings (⚠ in the table): the same warnings as the campaign; the history adds none. */
const WITH_WARNINGS = new Set(['2/3', '8/1', '12/1', '15/2']);

export const HISTORY_RECORDS: readonly HistoryRecord[] = ROWS.map(([nota, item, pontos, elegivel, jaPontuou, finais, historico, compras]) => ({
  key: { nota_id: nota, item_seq: item },
  pontos,
  elegivel,
  ja_pontuou: jaPontuou,
  pontos_finais: finais,
  pontos_historico: historico,
  compras_historico: compras,
  status: WITH_WARNINGS.has(`${nota}/${item}`) ? 'ok_with_warnings' : 'ok',
}));

export function historyRecord(nota: string, item: string): HistoryRecord {
  const found = HISTORY_RECORDS.find((record) => record.key.nota_id === nota && record.key.item_seq === item);
  if (!found) throw new Error(`O registro (${nota}, ${item}) não é calculado no histórico.`);
  return found;
}

/** The items of each client in the window of February 2026 (Contratos, "Por cliente"), as the screen shows them. */
export interface ExpectedItem {
  campanha_id: string;
  valor_compra: string | null;
  taxa: string;
  data_pontuacao: string;
}

export const CLIENT_ITEMS: Readonly<Record<string, readonly ExpectedItem[]>> = {
  // Client 1 (invoices 1, 4 and 17): ids 1 and 2, in the order of the date.
  '1': [
    { campanha_id: '1', valor_compra: '200,00', taxa: '0,0500', data_pontuacao: '10/01/2026' },
    { campanha_id: '1', valor_compra: '100,00', taxa: '0,1000', data_pontuacao: '25/01/2026' },
  ],
  // Client 2 (invoices 2, 8 and 18): id 3, on the first day of the window.
  '2': [{ campanha_id: '1', valor_compra: '150,00', taxa: '0,0400', data_pontuacao: '02/01/2026' }],
  // Client 3: ids 4 and 5 are out of the window (a day before and the day of the anchor).
  '3': [],
  // Client 4 (invoices 5 and 13): id 6 is of the campaign 2: in the list, out of the `onde`.
  '4': [{ campanha_id: '2', valor_compra: '500,00', taxa: '0,0200', data_pontuacao: '20/01/2026' }],
};

/** The totals of the batch of February 2026 (the same as the campaign: the history adds no status). */
export const HISTORY_TOTALS = { read: 58, ok: 44, warnings: 4, errors: 2, ignored: 6, filtered: 2 } as const;

/** The counts of "Pontuações anteriores" in the preview and in the panel (Contratos). */
export const SCORES_COUNTS = { found: 29, noItems: 19, overLimit: 0, average: '0,98', max: 2 } as const;

// --- The reference file ------------------------------------------------------------------------------------------------

export const HISTORY_FILE_HEADER = ['nota_id', 'item_seq', 'pontos', 'elegivel', 'ja_pontuou', 'pontos_historico', 'compras_historico', 'pontos_finais', 'status'];

/** The file of the simulated mode: the 48 records of the table and the 10 without output with their status. */
function simulatedFile(): string {
  const batch = runBatch(CAMPAIGN_DEFINITION_6, { periodo: { start: DATA_MONTH.start, end: DATA_MONTH.end } }, 'tenant', 'workflow');
  const rows = batch.map((record) => {
    const key = { nota_id: record.recordKey.nota_id ?? '', item_seq: record.recordKey.item_seq ?? '' };
    const calculated = HISTORY_RECORDS.find((each) => each.key.nota_id === key.nota_id && each.key.item_seq === key.item_seq);
    if (!calculated) return [key.nota_id, key.item_seq, '', '', '', '', '', '', record.status];
    return [
      key.nota_id,
      key.item_seq,
      calculated.pontos,
      String(calculated.elegivel),
      String(calculated.ja_pontuou),
      calculated.pontos_historico,
      calculated.compras_historico,
      calculated.pontos_finais,
      calculated.status,
    ];
  });
  return writeCsv({ header: HISTORY_FILE_HEADER, rows });
}

/** The backend's folder: FLUXO_BACKEND_DIR (worktree mode) or ../backend, as `pnpm generate:api`. */
function backendDir(): string {
  const configured = process.env.FLUXO_BACKEND_DIR?.trim();
  return configured ? resolve(configured) : resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'backend');
}

/** The reference file of the history in the mode of the test. */
export function historyReferenceFile(mode: E2EMode): string {
  if (mode === 'simulated') return simulatedFile();
  const path = resolve(backendDir(), 'tests', 'fixtures', 'reference_campaign', HISTORY_FILE_NAME);
  if (!existsSync(path)) {
    throw new Error(`Modo real: o arquivo de referência do histórico não existe em ${path}. Defina FLUXO_BACKEND_DIR com a pasta do back (B206, B207).`);
  }
  return readFileSync(path, 'utf8');
}
