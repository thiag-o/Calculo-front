import { useId, useRef, useState } from 'react';
import type { ApiError } from '../../api';
import { Badge, Button, Checkbox, Notice, Text } from '../../design-system';
import { useSession } from '../../session';
import type { Execution } from '../api';
import { dateTime, parametersSummary } from '../list/format';
import { REPROCESS_PERMISSION } from '../reprocessing';
import { DependentSummary } from './DependentSummary';
import {
  DEPENDENT_STATUS,
  failedText,
  isNotPropagatable,
  keptUntilText,
  listErrorMessage,
  newestExecutionOf,
  removedText,
  selectedCountText,
  selectionReason,
  type Dependent,
} from './messages';
import { PropagationDialog } from './PropagationDialog';
import { useKeptFocus } from './useKeptFocus';
import { useDependents } from './queries';
import './propagation.css';

export interface DependentsSectionProps {
  execution: Execution;
  /** Opens the panel of another execution; without it, there is no **Abrir execução**. */
  onOpenExecution?: (id: string) => void;
  /** Opens a workflow; without it, the names are plain text. */
  onOpenWorkflow?: (id: string) => void;
  /** Who gets the focus when the control that had it goes away with the whole section: the title of the panel. */
  fallbackFocus: () => HTMLElement | null;
}

/** Only a finished real execution can be propagated from (E14-41). */
function propagates({ mode, status }: Execution): boolean {
  const real = mode === 'batch' || mode === 'reprocessing' || mode === 'failure_retry';
  return real && (status === 'completed' || status === 'completed_with_errors');
}

/**
 * The section **Dependentes** of the panel (E14-1 to E14-11, E14-40 to E14-46): who uses this result, one line each, and,
 * with `executions.reprocess`, the choice of the `ready` ones to reprocess. An empty list shows nothing, and so does a first
 * `409 not_propagatable`; with the list on screen, that `409` replaces it with its text. Mount it with `key={execution.id}`.
 */
export function DependentsSection({ execution, onOpenExecution, onOpenWorkflow, fallbackFocus }: DependentsSectionProps) {
  const titleId = useId();
  const canReprocess = useSession().hasPermission(REPROCESS_PERMISSION);
  const [refused, setRefused] = useState<ApiError | null>(null);
  const query = useDependents(execution.id, propagates(execution) && refused === null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  // A retry of the first read clears the error of the query: kept here, so the section stays on screen meanwhile.
  const [firstError, setFirstError] = useState<unknown>(null);
  const button = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLDivElement>(null);

  const data = query.data?.pages[0];
  if (data && firstError !== null) setFirstError(null);
  if (!data && query.error && query.error !== firstError) setFirstError(query.error);

  // One line per base: a page read again may bring one that another page has too.
  const everyItem = query.data?.pages.flatMap((page) => page.items) ?? [];
  const items: readonly Dependent[] = [...new Map(everyItem.map((item) => [item.base_execution.id, item])).values()];
  const chosen = items.filter((item) => item.status === 'ready' && selected.has(item.base_execution.id));
  // An item that stopped being `ready` leaves the choice (and does not come back marked).
  if (chosen.length !== selected.size) setSelected(new Set(chosen.map((item) => item.base_execution.id)));

  const list = useRef<HTMLUListElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const focus = useKeptFocus(
    () => heading.current ?? fallbackFocus(),
    moreButton,
    () => list.current,
  );

  if (!propagates(execution)) return null;
  const notPropagatable = refused ?? (isNotPropagatable(query.error) ? query.error : null);
  const failedFirst = !data && firstError !== null && !isNotPropagatable(firstError);
  const listed = data !== undefined && items.length > 0;

  function toggle(id: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function content() {
    if (failedFirst) {
      return (
        <Notice
          type="error"
          title="Não foi possível carregar os dependentes"
          actions={
            <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
              Tentar de novo
            </Button>
          }
        >
          {listErrorMessage(firstError)}
        </Notice>
      );
    }
    if (!data || !listed) return null;
    const origin = data.execution.workflow.name;
    if (notPropagatable) {
      const newest = newestExecutionOf(notPropagatable);
      return (
        <Notice
          type="warning"
          actions={
            newest && onOpenExecution ? (
              <Button size="small" aria-label={`Abrir execução de ${origin}`} onClick={() => onOpenExecution(newest)}>
                Abrir execução
              </Button>
            ) : undefined
          }
        >
          {notPropagatable.message}
        </Notice>
      );
    }
    return (
      <>
        {data.result_expires_at ? (
          <Text as="p" variant="label-13" emphasis="secondary">
            {keptUntilText(dateTime(data.result_expires_at))}
          </Text>
        ) : null}
        {data.failed_records > 0 ? <Notice type="warning">{failedText(data.failed_records, origin)}</Notice> : null}
        {data.removed_records > 0 ? <Notice type="warning">{removedText(data.removed_records, origin)}</Notice> : null}
        {query.isError ? (
          <Notice
            type="error"
            title="Não foi possível atualizar os dependentes"
            actions={
              <Button
                size="small"
                loading={query.isFetching}
                onClick={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}
              >
                Tentar de novo
              </Button>
            }
          >
            {listErrorMessage(query.error)}
          </Notice>
        ) : null}
        <ul ref={list} className="fc-propagation-list fc-propagation-items" role="list" aria-label="Lista de dependentes">
          {items.map((item) => (
            <Line
              key={item.base_execution.id}
              item={item}
              selectable={canReprocess}
              checked={selected.has(item.base_execution.id)}
              onCheck={(checked) => toggle(item.base_execution.id, checked)}
              onOpenExecution={onOpenExecution}
              onOpenWorkflow={onOpenWorkflow}
            />
          ))}
        </ul>
        {query.hasNextPage ? (
          <div>
            <Button
              ref={moreButton}
              size="small"
              loading={query.isFetchingNextPage}
              onClick={() => {
                focus.expectMore(items.length);
                void query.fetchNextPage();
              }}
            >
              Carregar mais dependentes
            </Button>
          </div>
        ) : null}
        {canReprocess ? (
          <div className="fc-propagation-actions">
            <Button
              ref={button}
              disabledReason={selectionReason(chosen.length)}
              showReason="beside"
              onClick={() => setConfirming(true)}
            >
              Reprocessar dependentes
            </Button>
            {chosen.length > 0 ? (
              <Text variant="label-13" emphasis="secondary">
                {selectedCountText(chosen.length)}
              </Text>
            ) : null}
          </div>
        ) : null}
      </>
    );
  }

  const shown = failedFirst || listed;
  return (
    <>
      {shown ? (
        <section className="fc-execution-box" aria-labelledby={titleId} onFocus={focus.onFocus} onBlur={focus.onBlur}>
          <div ref={heading} tabIndex={-1}>
            <Text as="h2" variant="heading-16" id={titleId}>
              Dependentes
            </Text>
          </div>
          {content()}
        </section>
      ) : null}
      {/* Outside the section: the answer stays on screen even if the list read again comes empty. */}
      {confirming ? (
        <PropagationDialog
          executionId={execution.id}
          items={chosen}
          allowed={canReprocess}
          onClose={() => setConfirming(false)}
          onSent={() => setSelected(new Set())}
          onNotPropagatable={(error) => {
            setRefused(error);
            setConfirming(false);
          }}
          onOpenExecution={onOpenExecution}
          focusOnClose={() => (button.current?.isConnected ? button.current : (heading.current ?? fallbackFocus()))}
        />
      ) : null}
    </>
  );
}

interface LineProps {
  item: Dependent;
  /** With the permission, a `ready` item has the box. */
  selectable: boolean;
  checked: boolean;
  onCheck: (checked: boolean) => void;
  onOpenExecution?: (id: string) => void;
  onOpenWorkflow?: (id: string) => void;
}

function Line({ item, selectable, checked, onCheck, onOpenExecution, onOpenWorkflow }: LineProps) {
  const { name, id } = item.workflow;
  const state = DEPENDENT_STATUS[item.status];
  const parameters = parametersSummary(item.parameters);
  const related = item.related_execution;
  return (
    <li className="fc-propagation-item" tabIndex={-1}>
      {selectable && item.status === 'ready' ? (
        <Checkbox
          className="fc-propagation-check"
          label={<span className="fc-visually-hidden">{`Selecionar ${[name, parameters].filter(Boolean).join(', ')}`}</span>}
          checked={checked}
          onCheckedChange={(value) => onCheck(value === true)}
        />
      ) : null}
      <div className="fc-propagation-content">
        <div className="fc-propagation-heading">
          {onOpenWorkflow ? (
            <button type="button" className="fc-execution-link" onClick={() => onOpenWorkflow(id)}>
              {name}
            </button>
          ) : (
            <Text variant="heading-14">{name}</Text>
          )}
          <Badge tone={state.tone}>{state.label}</Badge>
        </div>
        <DependentSummary item={item} showState />
        {item.message ? (
          <Text as="p" variant="label-13">
            {item.message}
          </Text>
        ) : null}
        {related && onOpenExecution ? (
          <div>
            <button
              type="button"
              className="fc-execution-link"
              aria-label={`Abrir execução de ${name}`}
              onClick={() => onOpenExecution(related.id)}
            >
              Abrir execução
            </button>
          </div>
        ) : null}
      </div>
    </li>
  );
}
