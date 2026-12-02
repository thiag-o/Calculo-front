// The expected results of the "Campanha de referência — orçamento" and of the "— teto por cliente" with the period of February
// 2026, calculated by hand in the backend plan (Contratos, "Campanha de referência — orçamento e teto por cliente", the table
// "Resultado esperado" and the lines after it), the same for both modes. The backend's acceptance (B232,
// `tests/reference_campaign/expected_budget.py` and `expected_cap.py`) calculates them again without looking at the table.
//
// The reference files: in real mode the backend's `tests/fixtures/reference_campaign/expected_budget.csv` and `expected_cap.csv`
// (B232), read from FLUXO_BACKEND_DIR (or ../backend); in simulated mode the same columns (the key, the 4 output fields and
// `status`) written from the table below, with the 10 records without output (2 errors, 6 ignored, 2 filtered) with the status
// of the campaign of epic 6 (checked by hand in epic 5).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { E2EMode } from '../../support/fixtures';
import { runBatch } from '../../epic-6/support/engine';
import { CAMPAIGN_DEFINITION_6 } from '../../epic-6/support/campaign';
import { writeCsv } from '../../epic-7/support/reference-file';
import { DATA_MONTH } from './campaign';

export const BUDGET_FILE_NAME = 'expected_budget.csv';
export const CAP_FILE_NAME = 'expected_cap.csv';

/** One of the 48 records that apply the state, in the order of application (`nota_id`, `item_seq`). */
export interface StateRecord {
  /** The position among the 48 (the record nº n is the version n + 1 of the budget in its first run). */
  position: number;
  key: { nota_id: string; item_seq: string };
  cliente: string;
  pontos: string;
  pontos_concedidos: string;
  orcamento_restante: string;
  pontos_cliente: string;
  teto_restante: string;
  status: 'ok' | 'ok_with_warnings';
}

type Row = [nota: string, item: string, cliente: string, pontos: string, concedidos: string, restante: string, cliente_pontos: string, teto: string];

/** The table "Resultado esperado" (budget from 1000.00, cap of 200.00 per client). */
const ROWS: readonly Row[] = [
  ['1', '1', '1', '23.34', '23.34', '976.66', '23.34', '176.66'],
  ['1', '2', '1', '57.80', '57.80', '918.86', '57.80', '118.86'],
  ['1', '3', '1', '13.14', '13.14', '905.72', '13.14', '105.72'],
  ['2', '1', '2', '5.50', '5.50', '900.22', '5.50', '194.50'],
  ['2', '2', '2', '0.00', '0.00', '900.22', '0.00', '194.50'],
  ['2', '3', '2', '0.00', '0.00', '900.22', '0.00', '194.50'],
  ['3', '1', '3', '125.97', '125.97', '774.25', '125.97', '74.03'],
  ['3', '3', '3', '13.55', '13.55', '760.70', '13.55', '60.48'],
  ['4', '1', '1', '32.96', '32.96', '727.74', '32.96', '72.76'],
  ['4', '2', '1', '38.85', '38.85', '688.89', '38.85', '33.91'],
  ['4', '3', '1', '5.08', '5.08', '683.81', '5.08', '28.83'],
  ['5', '1', '4', '7.19', '7.19', '676.62', '7.19', '192.81'],
  ['5', '2', '4', '116.70', '116.70', '559.92', '116.70', '76.11'],
  ['6', '1', '5', '150.00', '150.00', '409.92', '150.00', '50.00'],
  ['6', '3', '5', '16.72', '16.72', '393.20', '16.72', '33.28'],
  ['7', '1', '6', '17.12', '17.12', '376.08', '17.12', '182.88'],
  ['7', '2', '6', '14.45', '14.45', '361.63', '14.45', '168.43'],
  ['7', '3', '6', '7.13', '7.13', '354.50', '7.13', '161.30'],
  ['8', '1', '2', '33.88', '33.88', '320.62', '33.88', '160.62'],
  ['8', '2', '2', '121.97', '121.97', '198.65', '121.97', '38.65'],
  ['8', '3', '2', '7.91', '7.91', '190.74', '7.91', '30.74'],
  ['9', '1', '7', '125.97', '125.97', '64.77', '125.97', '74.03'],
  ['9', '2', '7', '3.03', '3.03', '61.74', '3.03', '71.00'],
  ['9', '3', '7', '0.00', '0.00', '61.74', '0.00', '71.00'],
  ['10', '1', '6', '31.79', '31.79', '29.95', '31.79', '129.51'],
  ['10', '2', '6', '45.68', '29.95', '0.00', '45.68', '83.83'],
  ['10', '3', '6', '36.26', '0.00', '0.00', '36.26', '47.57'],
  ['11', '1', '3', '7.46', '0.00', '0.00', '7.46', '53.02'],
  ['11', '2', '3', '2.15', '0.00', '0.00', '2.15', '50.87'],
  ['11', '3', '3', '98.55', '0.00', '0.00', '50.87', '0.00'],
  ['12', '1', '8', '0.00', '0.00', '0.00', '0.00', '200.00'],
  ['12', '2', '8', '14.38', '0.00', '0.00', '14.38', '185.62'],
  ['12', '3', '8', '16.50', '0.00', '0.00', '16.50', '169.12'],
  ['13', '1', '4', '27.99', '0.00', '0.00', '27.99', '48.12'],
  ['13', '2', '4', '19.43', '0.00', '0.00', '19.43', '28.69'],
  ['13', '3', '4', '2.54', '0.00', '0.00', '2.54', '26.15'],
  ['14', '2', '5', '150.00', '0.00', '0.00', '33.28', '0.00'],
  ['14', '3', '5', '9.73', '0.00', '0.00', '0.00', '0.00'],
  ['15', '1', '8', '26.28', '0.00', '0.00', '26.28', '142.84'],
  ['15', '2', '8', '15.40', '0.00', '0.00', '15.40', '127.44'],
  ['15', '3', '8', '2.79', '0.00', '0.00', '2.79', '124.65'],
  ['16', '1', '7', '1.38', '0.00', '0.00', '1.38', '69.62'],
  ['16', '2', '7', '20.33', '0.00', '0.00', '20.33', '49.29'],
  ['17', '1', '1', '129.45', '0.00', '0.00', '28.83', '0.00'],
  ['17', '2', '1', '148.32', '0.00', '0.00', '0.00', '0.00'],
  ['17', '3', '1', '12.95', '0.00', '0.00', '0.00', '0.00'],
  ['20', '1', '3', '6.78', '0.00', '0.00', '0.00', '0.00'],
  ['20', '3', '3', '150.00', '0.00', '0.00', '0.00', '0.00'],
];

/** The 4 records with warnings (⚠ in the table): the warnings of the campaign; the Estado block adds none. */
const WITH_WARNINGS = new Set(['2/3', '8/1', '12/1', '15/2']);

export const STATE_RECORDS: readonly StateRecord[] = ROWS.map(([nota, item, cliente, pontos, concedidos, restante, pontosCliente, teto], index) => ({
  position: index + 1,
  key: { nota_id: nota, item_seq: item },
  cliente,
  pontos,
  pontos_concedidos: concedidos,
  orcamento_restante: restante,
  pontos_cliente: pontosCliente,
  teto_restante: teto,
  status: WITH_WARNINGS.has(`${nota}/${item}`) ? 'ok_with_warnings' : 'ok',
}));

export function stateRecord(nota: string, item: string): StateRecord {
  const found = STATE_RECORDS.find((record) => record.key.nota_id === nota && record.key.item_seq === item);
  if (!found) throw new Error(`O registro (${nota}, ${item}) não aplica o estado.`);
  return found;
}

/** The budget's first run: 1000.00 (initial) → 0.00, version 49, 48 records; 49 lines in the statement. */
export const BUDGET_FIRST_RUN = { before: '1000.00', after: '0.00', version: 49, records: 48, lines: 49 } as const;

/** The adjustment after the first run: 0.00 → 500.00, version 50. */
export const ADJUSTMENT = { value: '500.00', version: 50, reason: 'Aporte extra aprovado pela diretoria' } as const;

/** The second run of the budget (the same period, confirming the overlap): (6, 1) gets 59.92 and the budget ends at version 98. */
export const BUDGET_SECOND_RUN = { before: '500.00', after: '0.00', version: 98, lastRecordGranted: { key: { nota_id: '6', item_seq: '1' }, granted: '59.92' } } as const;

/** Two runs in parallel on a copy whose new state starts at 2500.00: the first goes to 585.60, the other to 0.00, (6, 1) with 145.52. */
export const PARALLEL = { initial: '2500.00', middle: '585.60', granted: { key: { nota_id: '6', item_seq: '1' }, value: '145.52' }, lines: 97 } as const;

/** The cascades after the first run, the adjustment and the second run (current 0.00 at version 98). */
export const CASCADES = {
  fromSecond: { before: '2500.00', steps: 1, changed: 48, final: '585.60' },
  fromFirst: { before: '2000.00', steps: 3, final: '0.00' },
} as const;

/** The cap after its first run: 8 keys; client 2 → 30.74, client 8 → 124.65; client 1 has 10 lines (initial + 9 records). */
export const CAP_RUN = { keys: 8, values: { '2': '30.74', '8': '124.65' }, client1Lines: 10 } as const;

// --- The reference files -------------------------------------------------------------------------------------------------

export const BUDGET_FILE_HEADER = ['nota_id', 'item_seq', 'pontos', 'elegivel', 'pontos_concedidos', 'orcamento_restante', 'status'];
export const CAP_FILE_HEADER = ['nota_id', 'item_seq', 'pontos', 'elegivel', 'pontos_cliente', 'teto_restante', 'status'];

/** The file of the simulated mode: the 48 records of the table and the 10 without output with their status. */
function simulatedFile(kind: 'budget' | 'cap'): string {
  const batch = runBatch(CAMPAIGN_DEFINITION_6, { periodo: { start: DATA_MONTH.start, end: DATA_MONTH.end } }, 'tenant', 'workflow');
  const rows = batch.map((record) => {
    const key = { nota_id: record.recordKey.nota_id ?? '', item_seq: record.recordKey.item_seq ?? '' };
    const expected = STATE_RECORDS.find((each) => each.key.nota_id === key.nota_id && each.key.item_seq === key.item_seq);
    if (!expected) return [key.nota_id, key.item_seq, '', '', '', '', record.status];
    const elegivel = record.trace?.outputs.elegivel;
    const fields = kind === 'budget' ? [expected.pontos_concedidos, expected.orcamento_restante] : [expected.pontos_cliente, expected.teto_restante];
    return [key.nota_id, key.item_seq, expected.pontos, String(elegivel), ...fields, expected.status];
  });
  return writeCsv({ header: kind === 'budget' ? BUDGET_FILE_HEADER : CAP_FILE_HEADER, rows });
}

/** The backend's folder: FLUXO_BACKEND_DIR (worktree mode) or ../backend, as `pnpm generate:api`. */
function backendDir(): string {
  const configured = process.env.FLUXO_BACKEND_DIR?.trim();
  return configured ? resolve(configured) : resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'backend');
}

/** The reference file of the budget or of the cap in the mode of the test. */
export function stateReferenceFile(kind: 'budget' | 'cap', mode: E2EMode): string {
  if (mode === 'simulated') return simulatedFile(kind);
  const name = kind === 'budget' ? BUDGET_FILE_NAME : CAP_FILE_NAME;
  const path = resolve(backendDir(), 'tests', 'fixtures', 'reference_campaign', name);
  if (!existsSync(path)) {
    throw new Error(`Modo real: o arquivo de referência ${name} não existe em ${path}. Defina FLUXO_BACKEND_DIR com a pasta do back (B232).`);
  }
  return readFileSync(path, 'utf8');
}
