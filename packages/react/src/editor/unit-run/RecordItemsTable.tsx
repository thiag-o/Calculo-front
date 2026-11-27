import type { Schemas } from '../../api';
import { Text } from '../../design-system';
import { formatValue } from '../values';
import './unit-run.css';

type DataType = Schemas['DataType'];
type Item = { readonly [field: string]: string | boolean | null };

/** An empty (null) cell of an item, in words (E8-23). */
export const EMPTY_ITEM_VALUE = 'vazio';

/** "1 item", "2 itens", "Nenhum item". */
export function itemsCountText(count: number): string {
  if (count === 0) return 'Nenhum item';
  return count === 1 ? '1 item' : `${count.toLocaleString('pt-BR')} itens`;
}

/** The note under a table cut at the API limit: "Mostrando 100 de 101 itens." */
export function itemsCutNote(shown: number, total: number): string {
  return `Mostrando ${shown.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')} itens.`;
}

export interface RecordItemsTableProps {
  /** The items of the list, in the order the API gave (the `order_by` of the block). */
  items: readonly Item[];
  /** All the items the record has, when `items` was cut (`items_truncated`): the note says how many are shown. */
  total?: number;
  /** The fields as the table shows them, in order; without it, the fields of the items in order of appearance. */
  columns?: readonly string[];
  /** The type of each field, to show numbers and dates in the Brazilian pattern. */
  types?: ReadonlyMap<string, DataType | null | undefined>;
  /** Names the table for people using a screen reader (`Itens de Pontuações`). */
  label: string;
}

/** The fields of the items in order of appearance. */
function columnsOf(items: readonly Item[]): string[] {
  const columns: string[] = [];
  for (const item of items) for (const field of Object.keys(item)) if (!columns.includes(field)) columns.push(field);
  return columns;
}

/**
 * The items of a Multiple Source block for one record (E8-23): a compact table, one column per field, a null as
 * "vazio" and, when the list was cut, the note "Mostrando 100 de 250 itens.". The scroll area takes the focus, so the
 * keyboard can scroll a wide table.
 */
export function RecordItemsTable({ items, total, columns, types, label }: RecordItemsTableProps) {
  const fields = columns ?? columnsOf(items);
  const cut = total !== undefined && total > items.length;
  return (
    <div className="fc-unit-run-items">
      <div className="fc-unit-run-items-scroll" tabIndex={0} role="region" aria-label={label}>
        <table className="fc-unit-run-items-table">
          <caption className="fc-visually-hidden">{label}</caption>
          <thead>
            <tr>
              {fields.map((field) => (
                <th key={field} scope="col">
                  {field}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr key={index}>
                {fields.map((field) => (
                  <td key={field}>
                    {item[field] === null || item[field] === undefined ? (
                      <span className="fc-unit-run-items-empty">{EMPTY_ITEM_VALUE}</span>
                    ) : (
                      formatValue(item[field], types?.get(field))
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cut ? (
        <Text as="p" variant="label-12" emphasis="secondary" className="fc-unit-run-items-note">
          {itemsCutNote(items.length, total)}
        </Text>
      ) : null}
    </div>
  );
}
