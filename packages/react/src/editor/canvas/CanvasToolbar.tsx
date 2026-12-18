import { useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '../../design-system';
import { useDraftEditor } from '../draft';
import { GROUP_ACTION } from '../groups';
import type { SourceMode } from '../sources';
import type { NewBlockKind } from './graph';
import { BLOCK_KIND_LABELS, MULTIPLE_SOURCE_TOOL_LABEL, SOURCE_TOOL_LABEL, STATE_TOOL_LABEL } from './messages';

/**
 * The tools in order: the two blocks that start empty, the Fonte and the Fonte Múltiplo, which ask for their dataset
 * first (the same dialog, opened in another mode), and the Estado, which asks for its state first (E9-24).
 */
const KINDS: readonly (NewBlockKind | 'source' | 'multiple' | 'state')[] = ['calculation', 'decision_table', 'source', 'multiple', 'state'];

/** The label of each tool. */
const TOOL_LABELS: Readonly<Record<(typeof KINDS)[number], string>> = {
  ...BLOCK_KIND_LABELS,
  source: SOURCE_TOOL_LABEL,
  multiple: MULTIPLE_SOURCE_TOOL_LABEL,
  state: STATE_TOOL_LABEL,
};

export interface CanvasToolbarProps {
  onAdd: (kind: NewBlockKind) => void;
  /** Fonte and Fonte Múltiplo: the dialog that asks for the dataset opens (the block needs one), in that mode. */
  onAddSource: (mode: SourceMode) => void;
  /** Estado: the "Novo bloco de Estado" dialog opens (the block needs a state). */
  onAddState: () => void;
  /** From 1280px of module width down, only the category squares, with the name in the tooltip (estilos §15). */
  compact: boolean;
  /** Agrupar: the picked blocks (or the selected one) go into a new group. */
  onGroup: () => void;
  /** Why Agrupar is disabled (nothing picked, or blocks of different groups). */
  groupReason?: string;
}

/**
 * The floating toolbar at the bottom center of the canvas (estilos §8): one button per block type (Cálculo, Tabela de
 * Decisão, Fonte, Fonte Múltiplo, E8-19, and Estado, E9-24), each with its category
 * square (a toolbar in WAI-ARIA: one Tab stop, the arrows go between the buttons), and Agrupar, with the group square.
 */
export function CanvasToolbar({ onAdd, onAddSource, onAddState, compact, onGroup, groupReason }: CanvasToolbarProps) {
  // A workflow função has no Estado block (E12-24).
  const isFunction = useDraftEditor().definition.kind === 'function';
  const kinds = isFunction ? KINDS.filter((kind) => kind !== 'state') : KINDS;
  const [current, setCurrent] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const next =
      event.key === 'Home' ? 0 : event.key === 'End' ? kinds.length - 1 : step === 0 ? null : (current + step + kinds.length) % kinds.length;
    if (next === null) return;
    event.preventDefault();
    setCurrent(next);
    buttons.current[next]?.focus();
  };

  const groupSquare = <span className="fc-canvas-category" data-kind="group" aria-hidden="true" />;
  const group = {
    variant: 'ghost' as const,
    size: 'small' as const,
    icon: groupSquare,
    disabledReason: groupReason,
    onClick: onGroup,
    className: 'fc-canvas-tool',
  };

  return (
    <div className="fc-canvas-toolbar">
      <div className="fc-canvas-tools" role="toolbar" aria-label="Incluir bloco" aria-orientation="horizontal" onKeyDown={onKeyDown}>
        {kinds.map((kind, index) => {
          const square = <span className="fc-canvas-category" data-kind={kind} aria-hidden="true" />;
          const common = {
            ref: (element: HTMLButtonElement | null) => {
              buttons.current[index] = element;
            },
            variant: 'ghost' as const,
            size: 'small' as const,
            icon: square,
            tabIndex: index === current ? 0 : -1,
            onFocus: () => setCurrent(index),
            onClick: () => {
              if (kind === 'source') onAddSource('linear');
              else if (kind === 'multiple') onAddSource('multiple');
              else if (kind === 'state') onAddState();
              else onAdd(kind);
            },
            className: 'fc-canvas-tool',
          };
          const label = TOOL_LABELS[kind];
          return compact ? (
            <Button key={kind} {...common} iconOnly label={label} />
          ) : (
            <Button key={kind} {...common}>
              {label}
            </Button>
          );
        })}
      </div>
      <span className="fc-canvas-toolbar-divider" aria-hidden="true" />
      {compact ? <Button {...group} iconOnly label={GROUP_ACTION} /> : <Button {...group}>{GROUP_ACTION}</Button>}
    </div>
  );
}
