// Texts of the tests section: counts, dates and the short SHA-256, in the Brazilian format (estilos.md §3 and §10).
import type { TestCase, TestCaseOrigin } from './queries';

/** The badge of each origin (estilos.md §7.4): "Cliente" blue, "Configurador" neutral. */
export const ORIGIN_BADGE: Record<TestCaseOrigin, { label: string; tone: 'blue' | 'gray' }> = {
  client: { label: 'Cliente', tone: 'blue' },
  configurator: { label: 'Configurador', tone: 'gray' },
};

/** "1 teste", "5 testes · 4 do cliente" (E10-27). */
export function testCount(tests: readonly TestCase[]): string {
  const total = tests.length;
  const client = tests.filter((test) => test.origin === 'client').length;
  const count = `${total.toLocaleString('pt-BR')} ${total === 1 ? 'teste' : 'testes'}`;
  return client > 0 ? `${count} · ${client.toLocaleString('pt-BR')} do cliente` : count;
}

/** "4 testes importados de casos-do-cliente.txt." (E10-27). */
export function importedText(count: number, fileName: string): string {
  return count === 1 ? `1 teste importado de ${fileName}.` : `${count.toLocaleString('pt-BR')} testes importados de ${fileName}.`;
}

const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** "10/12/2026 às 10:55", in the user's time zone; empty if the date is invalid. */
export function dateTime(iso: string): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return '';
  const parts = dateTimeFormat.formatToParts(when);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  return `${value('day')}/${value('month')}/${value('year')} às ${value('hour')}:${value('minute')}`;
}

/** The SHA-256 as the detail shows it: the first 12 characters and "…" (the whole one goes to the `title` and the copy). */
export function shortHash(sha256: string): string {
  return sha256.length > 12 ? `${sha256.slice(0, 12)}…` : sha256;
}

/** Upload limit of the contract (1 MB, `413 file_too_large`), also checked in the browser. */
export const MAX_IMPORT_BYTES = 1024 * 1024;

/** Only `.txt` (UTF-8, one test per line, E10-9). The file input also offers only them. */
export const TXT_ACCEPT = '.txt,text/plain';

export function isTxt(file: Pick<File, 'name'>): boolean {
  return file.name.toLowerCase().endsWith('.txt');
}
