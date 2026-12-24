import { useMemo, type ReactNode } from 'react';
import type { Schemas } from '../../api';
import { Badge, Notice, Status, Text, type StatusTone } from '../../design-system';
import type { DraftSymbol, WorkflowDefinition } from '../draft';
import { BATCH_SOURCE_NAME, COUNT_NOTE, INITIAL_VALUE_BADGE, ROOT_GROUP_NAME, STATE_NOTE, countText, readErrorTitle, stateText } from './messages';
import type { LastPreview, PreviewGroup, PreviewSource } from './queries';
import { formatValue, variableTypes } from '../values';
import { columnsOf, nodesById, outputFieldTypes, recordKeyText, type RecordKey, type Value } from './values';

type DataType = Schemas['DataType'];
type Types = ReadonlyMap<string, DataType | null>;

/** An empty (null) cell of an item, in words, as in the Calcular (E8-23). */
const EMPTY_ITEM_VALUE = 'vazio';

/** The record status (estilos.md §7.5): dot + word. */
const recordStatus: Record<Schemas['UnitRunStatus'], { tone: StatusTone; word: string }> = {
  ok: { tone: 'green', word: 'ok' },
  ok_with_warnings: { tone: 'amber', word: 'com avisos' },
  error: { tone: 'red', word: 'erro' },
  ignored: { tone: 'gray', word: 'ignorado' },
  filtered: { tone: 'multi', word: 'filtrado' },
  // E13-48: the record that reads a failed record of an origin; the dot is the "decision" one (estilos.md §7.5).
  blocked: { tone: 'decision', word: 'bloqueado' },
};

const MODE_LABELS: Record<Schemas['SourceMode'], string> = { linear: 'Linear', filter: 'Filtro', multiple: 'Múltiplo' };

/**
 * The dot of a count is the status those records get (estilos.md §7.5), by the policy of the block: no line with
 * "Gerar erro" is an error, with "Manter vazio" a warning, with "Descartar" ignored; more than one line with "Gerar erro"
 * is an error and with "Aceitar a primeira linha" a warning. A zero count is gray.
 */
/** A block that is now a Filtro has no policy to judge the counts by: the dot stays neutral (zero is gray anyway). */
function blockTone(node: { mode: string } | undefined, count: number, policyTone: () => StatusTone): StatusTone {
  return count === 0 || node?.mode === 'filter' ? 'gray' : policyTone();
}

function noMatchTone(count: number, policy: Schemas['NoMatchPolicy'] | undefined): StatusTone {
  if (count === 0) return 'gray';
  if (policy === 'keep_null') return 'amber';
  if (policy === 'discard') return 'gray';
  return 'red';
}

function multipleRowsTone(count: number, policy: Schemas['MultipleRowsPolicy'] | undefined): StatusTone {
  if (count === 0) return 'gray';
  return policy === 'accept_first' ? 'amber' : 'red';
}

export interface PreviewResultProps {
  last: LastPreview;
  /** The definition being edited: a block removed since the preview can no longer be selected. */
  currentDefinition: WorkflowDefinition;
  /** The symbols of the analysis: the type of each variable, to show its values. */
  symbols: readonly DraftSymbol[];
  /** Selects a block (or group) in the canvas. */
  onSelectNode: (nodeId: string) => void;
  /** Selects the Fonte do lote bar (a read error of the batch source). */
  onSelectBatchSource: () => void;
}

/**
 * The result of "Rodar prévia" (E5-11, design §6): per Fonte block, the counts, the example keys and the sample of the
 * lines brought; per group (the root too), the example records with the Input and the Output side by side. A read error
 * (`schema_drift`, `source_read_denied`, `parameter_table_rows`) takes the place of the lists, with the block name.
 */
export function PreviewResult({ last, currentDefinition, symbols, onSelectNode, onSelectBatchSource }: PreviewResultProps) {
  const { preview, definition } = last;
  const nodes = useMemo(() => nodesById(definition), [definition]);
  const current = useMemo(() => nodesById(currentDefinition), [currentDefinition]);
  const types = useMemo(() => variableTypes(definition, symbols), [definition, symbols]);
  const outputTypes = useMemo(() => outputFieldTypes(definition, types), [definition, types]);

  const blockName = (nodeId: string | null) => {
    if (nodeId === null) return <BlockName name={BATCH_SOURCE_NAME} onSelect={onSelectBatchSource} />;
    const name = nodes.get(nodeId)?.name ?? nodeId;
    return <BlockName name={name} onSelect={current.has(nodeId) ? () => onSelectNode(nodeId) : null} />;
  };

  if (preview.error) {
    return (
      <div className="fc-preview-result">
        <Notice type="error" title={readErrorTitle(preview.error.code)}>
          <span className="fc-preview-error">
            {blockName(preview.error.node_id)}
            <span>{preview.error.message}</span>
          </span>
        </Notice>
      </div>
    );
  }

  return (
    <div className="fc-preview-result">
      <Text as="p" variant="label-13" emphasis="secondary" className="fc-preview-note">
        {COUNT_NOTE}
      </Text>
      {preview.counted_records === 0 ? (
        <Text as="p" variant="label-13" emphasis="secondary" className="fc-preview-none">
          A fonte do lote não trouxe nenhum registro. Confira os filtros da fonte do lote.
        </Text>
      ) : (
        <>
          <section className="fc-preview-section" aria-label="Blocos Fonte">
            <h4 className="fc-preview-subtitle">Blocos Fonte</h4>
            {preview.sources.length > 0 ? (
              <ul className="fc-preview-items">
                {preview.sources.map((source) => {
                  const node = nodes.get(source.node_id);
                  return (
                    <SourceItem
                      key={source.node_id}
                      source={source}
                      name={blockName(source.node_id)}
                      label={node?.name ?? source.node_id}
                      node={node?.type === 'source' ? node : undefined}
                      types={types}
                      symbols={symbols}
                    />
                  );
                })}
              </ul>
            ) : (
              <Text as="p" variant="label-13" emphasis="secondary" className="fc-preview-none">
                O workflow não tem blocos Fonte.
              </Text>
            )}
          </section>

          {preview.state_blocks.length > 0 ? (
            <section className="fc-preview-section" aria-label="Estados">
              <h4 className="fc-preview-subtitle">Estados</h4>
              <Text as="p" variant="label-13" emphasis="secondary" className="fc-preview-note">
                {STATE_NOTE}
              </Text>
              <ul className="fc-preview-items">
                {preview.state_blocks.map((block) => (
                  <StateItem key={block.node_id} block={block} name={<BlockName name={block.state_name} onSelect={current.has(block.node_id) ? () => onSelectNode(block.node_id) : null} />} type={stateValueType(symbols, block.node_id)} />
                ))}
              </ul>
            </section>
          ) : null}

          <section className="fc-preview-section" aria-label="Grupos">
            <h4 className="fc-preview-subtitle">Grupos</h4>
            <ul className="fc-preview-items">
              {preview.groups.map((group) => {
                const root = group.node_id === null;
                const label = root ? ROOT_GROUP_NAME : (nodes.get(group.node_id!)?.name ?? group.node_id!);
                return (
                  <GroupItem
                    key={group.node_id ?? ''}
                    group={group}
                    name={root ? <span className="fc-preview-name fc-preview-name-static">{ROOT_GROUP_NAME}</span> : blockName(group.node_id)}
                    label={label}
                    inputTypes={types}
                    outputTypes={root ? outputTypes : types}
                  />
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

/**
 * The type of the value of an Estado block, from the symbols of the analysis (`origin: state_value`, E9-23): the API sends
 * the values as text and the type decides how they show (`1.000,00`).
 */
export function stateValueType(symbols: readonly DraftSymbol[], nodeId: string): DataType | undefined {
  const found = symbols.find((symbol) => symbol.origin === 'state_value' && symbol.node_id === nodeId);
  return found?.type ?? undefined;
}

interface StateItemProps {
  block: Schemas['PreviewStateBlock'];
  name: ReactNode;
  type: DataType | undefined;
}

/**
 * One line per Estado block (E9-25): "começa em 1.000,00 · termina em 0,00 · 48 registros aplicados" for a global state,
 * "8 chaves · 48 registros aplicados" for one by key, with the neutral "valor inicial" when a start came from the initial
 * value. The numbers are the API's, only formatted.
 */
function StateItem({ block, name, type }: StateItemProps) {
  const parts = block.keyed
    ? [stateText.keys(block.keys ?? 0), stateText.applied(block.records_applied)]
    : [stateText.start(formatValue(block.start, type)), stateText.end(formatValue(block.end, type)), stateText.applied(block.records_applied)];
  return (
    <li className="fc-preview-item fc-preview-state">
      <div className="fc-preview-item-head">
        <span className="fc-preview-state-name">
          {name}
          <span>:</span>
        </span>
        <Text as="span" variant="label-13" className="fc-preview-state-line">
          {parts.join(' · ')}
        </Text>
        {block.initial_used ? <Badge>{INITIAL_VALUE_BADGE}</Badge> : null}
      </div>
    </li>
  );
}

function BlockName({ name, onSelect }: { name: string; onSelect: (() => void) | null }) {
  if (!onSelect) return <span className="fc-preview-name fc-preview-name-static">{name}</span>;
  return (
    <button type="button" className="fc-preview-name" aria-label={`${name}: selecionar no canvas`} onClick={onSelect}>
      {name}
    </button>
  );
}

interface SourceItemProps {
  source: PreviewSource;
  name: ReactNode;
  /** The block name as text (for the table caption and the lists' names). */
  label: string;
  node: Extract<WorkflowDefinition['root']['nodes'][number], { type: 'source' }> | undefined;
  types: Types;
  symbols: readonly DraftSymbol[];
}

function SourceItem({ source, name, label, node, types, symbols }: SourceItemProps) {
  return (
    <li className="fc-preview-item">
      <div className="fc-preview-item-head">
        {name}
        <Text as="span" variant="label-12" emphasis="secondary">
          {MODE_LABELS[source.mode]}
        </Text>
      </div>
      <ul className="fc-preview-counts" aria-label={`Contagens de ${label}`}>
        {source.mode === 'multiple' ? (
          <>
            <li>
              <Status tone={(source.found ?? 0) > 0 ? 'green' : 'gray'}>{countText.withItems(source.found ?? 0)}</Status>
            </li>
            <li>
              <Status tone="gray">{countText.withoutItems(source.no_items ?? 0)}</Status>
            </li>
            <li>
              <Status tone={(source.item_limit_exceeded ?? 0) > 0 ? 'red' : 'gray'}>{countText.overLimit(source.item_limit_exceeded ?? 0)}</Status>
            </li>
            <li>
              <Text as="span" variant="label-13">
                {countText.averageItems(source.avg_items)}
              </Text>
            </li>
            <li>
              <Text as="span" variant="label-13">
                {countText.maxItems(source.max_items)}
              </Text>
            </li>
          </>
        ) : source.mode === 'linear' ? (
          <>
            <li>
              <Status tone={(source.found ?? 0) > 0 ? 'green' : 'gray'}>{countText.found(source.found ?? 0)}</Status>
            </li>
            <li>
              <Status tone={blockTone(node, source.no_match ?? 0, () => noMatchTone(source.no_match ?? 0, node?.mode === 'linear' ? node.no_match : undefined))}>{countText.noMatch(source.no_match ?? 0)}</Status>
            </li>
            <li>
              <Status tone={blockTone(node, source.multiple_rows ?? 0, () => multipleRowsTone(source.multiple_rows ?? 0, node?.mode === 'linear' ? node.multiple_rows : undefined))}>
                {countText.multipleRows(source.multiple_rows ?? 0, source.max_rows)}
              </Status>
            </li>
          </>
        ) : (
          <>
            <li>
              <Status tone={(source.kept ?? 0) > 0 ? 'green' : 'gray'}>{countText.kept(source.kept ?? 0)}</Status>
            </li>
            <li>
              <Status tone={(source.filtered ?? 0) > 0 ? 'multi' : 'gray'}>{countText.filtered(source.filtered ?? 0)}</Status>
            </li>
          </>
        )}
      </ul>
      <ExampleKeys title="Sem correspondência" label={label} keys={source.no_match_keys} />
      <ExampleKeys title="Com mais de uma linha" label={label} keys={source.multiple_rows_keys} />
      <ExampleKeys title="Com o máximo de itens" label={label} keys={source.max_items_keys} />
      {source.mode === 'multiple' ? (
        <ItemsTable caption={`Amostra de itens de ${label}`} items={source.item_rows} types={itemTypes(symbols, source.node_id)} />
      ) : (
        <ValuesTable caption={`Amostra de ${label}`} rows={source.rows} types={types} empty="Nenhuma linha trazida." />
      )}
    </li>
  );
}

function ExampleKeys({ title, label, keys }: { title: string; label: string; keys: readonly RecordKey[] }) {
  if (keys.length === 0) return null;
  return (
    <div className="fc-preview-keys">
      <Text as="span" variant="label-12" emphasis="secondary">
        {title}:
      </Text>
      <ul className="fc-preview-key-list" aria-label={`${title} em ${label}: chaves de exemplo`}>
        {keys.map((key, index) => (
          <li key={index} className="fc-preview-key">
            {recordKeyText(key)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The lines brought by a Fonte block: one column per variable, `mono-13`, scrolling sideways. */
function ValuesTable({ caption, rows, types, empty }: { caption: string; rows: readonly Record<string, Value>[]; types: Types; empty: string }) {
  const columns = columnsOf(rows);
  if (rows.length === 0 || columns.length === 0) {
    return (
      <Text as="p" variant="label-13" emphasis="secondary" className="fc-preview-none">
        {empty}
      </Text>
    );
  }
  return (
    <div className="fc-preview-scroll" tabIndex={0} role="region" aria-label={caption}>
      <table className="fc-preview-table">
        <caption className="fc-visually-hidden">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {columns.map((column) => (
                <td key={column}>{formatValue(row[column], types.get(column))}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The items brought by a Fonte block in the Múltiplo mode: the record key first, then one column per variable. */
function ItemsTable({ caption, items, types }: { caption: string; items: readonly Schemas['PreviewItem'][]; types: Types }) {
  const columns = columnsOf(items.map((item) => item.values));
  if (items.length === 0) {
    return (
      <Text as="p" variant="label-13" emphasis="secondary" className="fc-preview-none">
        Nenhum item trazido.
      </Text>
    );
  }
  return (
    <div className="fc-preview-scroll" tabIndex={0} role="region" aria-label={caption}>
      <table className="fc-preview-table">
        <caption className="fc-visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Registro</th>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={index}>
              <th scope="row">{recordKeyText(item.record_key)}</th>
              {columns.map((column) => (
                <td key={column}>
                  {item.values[column] === null || item.values[column] === undefined ? (
                    <span className="fc-preview-item-empty">{EMPTY_ITEM_VALUE}</span>
                  ) : (
                    formatValue(item.values[column], types.get(column))
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The types of the fields of the list a Múltiplo block brings (`valor_compra[]`), by the symbols of the analysis. */
function itemTypes(symbols: readonly DraftSymbol[], nodeId: string): Types {
  const types = new Map<string, DataType | null>();
  for (const symbol of symbols) if (symbol.node_id === nodeId && symbol.cardinality === 'multiple' && symbol.list !== null) types.set(symbol.name, symbol.type);
  return types;
}

interface GroupItemProps {
  group: PreviewGroup;
  name: ReactNode;
  label: string;
  inputTypes: Types;
  outputTypes: Types;
}

/** The example records of a group: the key and the status, then the Input and the Output side by side. */
function GroupItem({ group, name, label, inputTypes, outputTypes }: GroupItemProps) {
  const inputs = columnsOf(group.records.map((record) => record.inputs));
  const outputs = columnsOf(group.records.map((record) => record.outputs));
  const caption = `Registros de exemplo de ${label}`;
  // E13-48: the API sends no total of blocked records, so it is counted on the examples of the root group (D375). With up to
  // 20 records counted, the examples are all of them.
  const blocked = group.node_id === null ? group.records.filter((record) => record.status === 'blocked').length : 0;
  return (
    <li className="fc-preview-item">
      <div className="fc-preview-item-head">
        {name}
        {blocked > 0 ? <Status tone={recordStatus.blocked.tone}>{countText.blocked(blocked)}</Status> : null}
      </div>
      {group.records.length === 0 ? (
        <Text as="p" variant="label-13" emphasis="secondary" className="fc-preview-none">
          Nenhum registro chegou a este grupo.
        </Text>
      ) : (
        <div className="fc-preview-scroll" tabIndex={0} role="region" aria-label={caption}>
          <table className="fc-preview-table">
            <caption className="fc-visually-hidden">{caption}</caption>
            <thead>
              <tr>
                <th scope="col" rowSpan={2}>
                  Registro
                </th>
                <th scope="col" rowSpan={2}>
                  Situação
                </th>
                <th scope="colgroup" colSpan={Math.max(inputs.length, 1)} className="fc-preview-side">
                  Input
                </th>
                <th scope="colgroup" colSpan={Math.max(outputs.length, 1)} className="fc-preview-side">
                  Output
                </th>
              </tr>
              <tr>
                {inputs.length > 0 ? (
                  inputs.map((column, index) => (
                    <th key={column} scope="col" className={index === 0 ? 'fc-preview-side' : undefined}>
                      {column}
                    </th>
                  ))
                ) : (
                  <th scope="col" className="fc-preview-side">
                    —
                  </th>
                )}
                {outputs.length > 0 ? (
                  outputs.map((column, index) => (
                    <th key={column} scope="col" className={index === 0 ? 'fc-preview-side' : undefined}>
                      {column}
                    </th>
                  ))
                ) : (
                  <th scope="col" className="fc-preview-side">
                    —
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {group.records.map((record) => {
                const status = recordStatus[record.status];
                return (
                  <tr key={recordKeyText(record.record_key)}>
                    <th scope="row">{recordKeyText(record.record_key)}</th>
                    <td className="fc-preview-status">
                      <Status tone={status.tone}>{status.word}</Status>
                    </td>
                    {inputs.length > 0 ? (
                      inputs.map((column, index) => (
                        <td key={column} className={index === 0 ? 'fc-preview-side' : undefined}>
                          {formatValue(record.inputs[column], inputTypes.get(column))}
                        </td>
                      ))
                    ) : (
                      <td className="fc-preview-side">—</td>
                    )}
                    {outputs.length > 0 ? (
                      outputs.map((column, index) => (
                        <td key={column} className={index === 0 ? 'fc-preview-side' : undefined}>
                          {formatValue(record.outputs[column], outputTypes.get(column))}
                        </td>
                      ))
                    ) : (
                      <td className="fc-preview-side">—</td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </li>
  );
}
