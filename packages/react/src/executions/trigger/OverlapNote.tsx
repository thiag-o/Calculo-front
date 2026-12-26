import type { Ref } from 'react';
import { Button, Notice, Status } from '../../design-system';
import { STATUS_PRESENTATION } from '../api';
import { OVERLAP_MESSAGE, OVERLAP_REPROCESS_MESSAGE, OVERLAP_TITLE, overlapOrigin, type OverlappingExecution } from './messages';
import { whenText } from '../plan';

export interface OverlapNoteProps {
  /** The executions of the same scope, newest first (up to 5). */
  executions: readonly OverlappingExecution[];
  /** Opens the panel of an execution (the dialog closes first). Without it, the rows are only text. */
  onOpenExecution?: (id: string) => void;
  /**
   * **Reprocessar** (primary, E11-18): opens the reprocessing dialog from the newest execution of the scope. Without it
   * (no `executions.reprocess`, or no execution listed), the note offers only **Executar mesmo assim**.
   */
  onReprocess?: () => void;
  /** The **Reprocessar** button, which gets the focus back when the reprocessing dialog closes. */
  reprocessRef?: Ref<HTMLButtonElement>;
  /** The id of the form of the dialog: **Executar mesmo assim** submits it with `confirm_overlap`. */
  formId: string;
  /** The trigger is in flight: **Executar mesmo assim** shows it. */
  sending: boolean;
  /** Why nothing can be sent (a `blocked` origin of the plan): **Executar mesmo assim** is disabled with it. */
  disabledReason?: string;
}

/**
 * The note of the `409 scope_already_delivered` (E7-22, E11-18), inside the "Executar lote" dialog: the scope was already
 * delivered (or is running), what running again does, and the executions of that scope, each with state, when, who and a
 * link; then **Reprocessar** (primary) and **Executar mesmo assim** (secondary, the `confirm_overlap`).
 */
export function OverlapNote({ executions, onOpenExecution, onReprocess, reprocessRef, formId, sending, disabledReason }: OverlapNoteProps) {
  return (
    <Notice
      type="warning"
      title={OVERLAP_TITLE}
      actions={
        <>
          {onReprocess ? (
            <Button ref={reprocessRef} variant="primary" onClick={onReprocess}>
              Reprocessar
            </Button>
          ) : null}
          <Button type="submit" form={formId} loading={sending} disabledReason={disabledReason}>
            Executar mesmo assim
          </Button>
        </>
      }
    >
      <p className="fc-trigger-overlap-text">{onReprocess ? `${OVERLAP_MESSAGE} ${OVERLAP_REPROCESS_MESSAGE}` : OVERLAP_MESSAGE}</p>
      {executions.length > 0 ? (
        <ul className="fc-trigger-overlap-list" aria-label="Execuções do mesmo escopo">
          {executions.map((execution) => {
            const presentation = STATUS_PRESENTATION[execution.status];
            const when = whenText(execution.created_at);
            return (
              <li key={execution.id} className="fc-trigger-overlap-item">
                <Status tone={presentation.tone} pulsing={presentation.pulsing}>
                  {presentation.label}
                </Status>
                <span>{when}</span>
                <span>{overlapOrigin(execution)}</span>
                {onOpenExecution ? (
                  <button
                    type="button"
                    className="fc-trigger-link"
                    aria-label={`Abrir a execução de ${when}`}
                    onClick={() => onOpenExecution(execution.id)}
                  >
                    Abrir execução
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </Notice>
  );
}
