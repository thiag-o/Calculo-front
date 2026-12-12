import type { RefObject } from 'react';
import { Dialog, Status, Table, Text, textClasses } from '../../design-system';
import type { TableColumn } from '../../design-system';
import { dateTime } from '../access';
import { countsText, detailPairs, errorGroupOf, highlights, nestedJson, scalarText, isKnownKey } from './detail';
import type { Change, DetailPair } from './detail';
import { entityName, kindPresentation, shortId } from './eventTypes';
import type { ConfigurationEvent } from './queries';

const CHANGE_WORDS: Record<Exclude<Change, null>, string> = {
  changed: 'Alterado',
  added: 'Novo',
  removed: 'Removido',
};

/** A value: the text for a scalar, the JSON in mono-12 for an object or a list. */
function Value({ name, value }: { name: string; value: unknown }) {
  const text = name === 'counts' ? countsText(value) : scalarText(name, value);
  const group = name === 'error_group' ? errorGroupOf(value) : undefined;
  if (group !== undefined) {
    return (
      <Text variant="label-14" className="fc-config-wrap">
        {group.nodeId !== null ? `${group.nodeId} · ` : ''}
        <span className={textClasses({ variant: 'mono-12' })}>{group.code}</span>
      </Text>
    );
  }
  if (text !== undefined) {
    return (
      <Text variant="label-14" className="fc-config-wrap">
        {text}
      </Text>
    );
  }
  return (
    <pre className={`fc-config-json ${textClasses({ variant: 'mono-12' })}`}>{nestedJson(value)}</pre>
  );
}

const columns: readonly TableColumn<DetailPair>[] = [
  {
    key: 'field',
    title: 'Campo',
    width: '32%',
    skeletonWidth: 100,
    cell: (pair) => (
      <span className="fc-config-field">
        {isKnownKey(pair.key) ? (
          <Text variant="label-14" medium={pair.change !== null}>
            {pair.label}
          </Text>
        ) : (
          <Text variant="mono-13">{pair.label}</Text>
        )}
        {pair.change ? <Status tone="amber">{CHANGE_WORDS[pair.change]}</Status> : null}
      </span>
    ),
  },
  { key: 'before', title: 'Antes', skeletonWidth: 100, cell: (pair) => <Value name={pair.key} value={pair.before} /> },
  { key: 'after', title: 'Depois', skeletonWidth: 100, cell: (pair) => <Value name={pair.key} value={pair.after} /> },
];

export interface ConfigurationEventDetailProps {
  /** The event to show; `null` is none yet. It stays on screen while the dialog closes (the exit animation). */
  event: ConfigurationEvent | null;
  /** Whether the dialog is open. */
  open: boolean;
  onClose: () => void;
  /** Who gets the focus back on close (the "Ver detalhe" button). */
  focusOnClose: RefObject<HTMLElement | null>;
}

/**
 * The detail of an event (a dialog): who, when and what; the justification and the reason highlighted; and the
 * `before` and the `after` as label/value pairs, with what changed marked by word (never only by color).
 */
export function ConfigurationEventDetail({ event, open, onClose, focusOnClose }: ConfigurationEventDetailProps) {
  const kind = event ? kindPresentation(event.type) : null;
  const pairs = event ? detailPairs(event) : [];
  const notes = event ? highlights(event) : [];
  return (
    <Dialog
      open={open && event !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      focusOnClose={focusOnClose}
      className="fc-config-detail"
      title={kind ? kind.label : 'Detalhe do evento'}
      description={
        event
          ? `${dateTime(event.occurred_at)} · ${event.user ? event.user.name : 'Pessoa removida'} · ${entityName(event.entity)} · ${
              event.entity_label ?? shortId(event.entity_id)
            }`
          : undefined
      }
    >
      {event ? (
        <div className="fc-config-detail-body">
          {notes.map((note) => (
            <div key={note.key} className="fc-config-note">
              <Text variant="label-12" emphasis="secondary" as="p">
                {note.label}
              </Text>
              <Text variant="label-14" as="p" className="fc-config-wrap">
                {note.text}
              </Text>
            </div>
          ))}
          <Table
            caption="O que mudou"
            columns={columns}
            rows={pairs}
            rowKey={(pair) => pair.key}
            empty={
              <Text variant="label-14" emphasis="secondary" as="p" className="fc-config-no-detail">
                Este evento não guardou detalhes.
              </Text>
            }
          />
        </div>
      ) : null}
    </Dialog>
  );
}
