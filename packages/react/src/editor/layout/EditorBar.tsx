import { useState } from 'react';
import type { Schemas } from '../../api';
import { Badge, Button } from '../../design-system';
import { TriggerExecution } from '../../executions';
import { useSession } from '../../session';
import { EXECUTIONS_VIEW_PERMISSION } from '../../workflows';
import { READ_ONLY_REASON, SaveIndicator } from '../draft';
import { ProblemCounter } from '../problems';
import { ArrowLeftIcon } from './icons';
import { SimulateDraft, type SimulateDraftProps } from './SimulateDraft';
import { SubmitForReview, type SubmitForReviewProps } from './SubmitForReview';

/** In place of **Executar lote** in the bar of a workflow função (E12-24): it runs as a component, never by itself. */
export const FUNCTION_NOTE = 'Função · roda como componente';

export interface EditorBarProps {
  /** The workflow whose draft is open: "Executar lote" runs it. */
  workflowId: string;
  /** The workflow name, in the path. Without it (still loading), "Workflow". */
  workflowName?: string;
  /** ← : back to the workflow Overview. */
  onBack: () => void;
  /** Opens the workflow list (the "Workflows" of the path). Without it, the path shows the word only. */
  onOpenWorkflows?: () => void;
  readOnly: boolean;
  /**
   * The type of the workflow (E12-24). In a `function` the bar has no **Executar lote** nor **Simular**, and the note
   * "Função · roda como componente" takes the place of the first. Default: `batch`.
   */
  kind?: Schemas['WorkflowKind'];
  /** "● N problemas": opens the Problems tab. */
  onOpenProblems: () => void;
  /**
   * Opens the panel of an execution (`/executions/:id`). With it, the bar has "Executar lote" (with `executions.trigger`),
   * which opens the panel of the new execution (without `executions.view` the bar stays and tells the batch was created).
   * Without it, no button.
   */
  onOpenExecution?: (id: string) => void;
  /** The number of the published version the draft goes over: "baseado na v1". Without one (or still loading), nothing. */
  basedOnVersion?: number | null;
  /** **Rodar testes** (E10-26): runs the tests of the saved draft now. Without it, no button. */
  onRunTests?: () => void;
  /** The tests are running: **Rodar testes** shows it is busy. */
  runningTests?: boolean;
  /**
   * **Simular** (E11-16, with `simulations.run`): simulates the saved draft against what was delivered and opens the panel of the
   * simulation (without `executions.view` the bar stays and tells it was created). Without it, no button.
   */
  simulate?: Omit<SimulateDraftProps, 'onSimulated'>;
  /** **Enviar para revisão** (with `versions.submit`). Without it, no button. */
  submit?: SubmitForReviewProps;
}

/**
 * The editor bar (E4-20, E10-26; estilos.md §9 and §16): ←, the path (Workflows / name), the "Rascunho" badge and "baseado na
 * v1" (the published version, in mono), "Só leitura" without `workflows.edit`, the clickable "● N problemas", "Salvo há…" and,
 * on the right, "Executar lote" (secondary: it runs the published version, E6-19), **Rodar testes** (secondary), **Simular** (secondary,
 * disabled with the reason while saving or with problems) and **Enviar para revisão** (the main action of the bar, disabled with
 * the reason beside it).
 */
export function EditorBar({
  workflowId,
  workflowName,
  onBack,
  onOpenWorkflows,
  readOnly,
  kind = 'batch',
  onOpenProblems,
  onOpenExecution,
  basedOnVersion,
  onRunTests,
  runningTests = false,
  simulate,
  submit,
}: EditorBarProps) {
  const canViewExecutions = useSession().hasPermission(EXECUTIONS_VIEW_PERMISSION);
  const isFunction = kind === 'function';
  const [created, setCreated] = useState<'batch' | 'simulation' | null>(null);
  return (
    <>
      {/* Two groups: where the work is (name and state) and what can be done (the actions). When they do not fit on one line the
          actions go below, to the right (estilos.md §15). */}
      <div className="fc-editor-bar-start">
        <Button
          className="fc-editor-back"
          variant="ghost"
          size="small"
          iconOnly
          icon={<ArrowLeftIcon size={14} />}
          label="Voltar para a visão geral"
          onClick={onBack}
        />
        <nav aria-label="Você está em">
          <ol className="fc-editor-crumb">
            <li>
              {onOpenWorkflows ? (
                <button type="button" className="fc-editor-crumb-link" onClick={onOpenWorkflows}>
                  Workflows
                </button>
              ) : (
                <span className="fc-editor-crumb-text">Workflows</span>
              )}
            </li>
            <li>
              <span className="fc-editor-crumb-separator" aria-hidden="true">
                /
              </span>
              <span className="fc-editor-crumb-current" aria-current="page">
                {workflowName ?? 'Workflow'}
              </span>
            </li>
          </ol>
        </nav>
        <Badge>Rascunho</Badge>
        {basedOnVersion != null ? <span className="fc-editor-based-on">{`baseado na v${basedOnVersion}`}</span> : null}
        {readOnly ? (
          <>
            <Badge>Só leitura</Badge>
            <span className="fc-visually-hidden">{READ_ONLY_REASON}</span>
          </>
        ) : null}
        <ProblemCounter onOpen={onOpenProblems} />
        <SaveIndicator />
      </div>
      <div className="fc-editor-bar-actions">
        {created ? (
          <span role="status" className="fc-editor-triggered">
            {created === 'batch' ? 'Lote criado' : 'Simulação criada'}. Você não tem permissão para acompanhar as execuções.
          </span>
        ) : null}
        {isFunction ? <span className="fc-editor-function-note">{FUNCTION_NOTE}</span> : null}
        {!isFunction && onOpenExecution ? (
          <TriggerExecution
            workflowId={workflowId}
            // The executions of the overlap note open their panel, which takes `executions.view`.
            onOpenExecution={canViewExecutions ? onOpenExecution : undefined}
            onTriggered={(execution) => (canViewExecutions ? onOpenExecution(execution.id) : setCreated('batch'))}
          />
        ) : null}
        {onRunTests ? (
          <Button className="fc-editor-bar-action" loading={runningTests} onClick={onRunTests}>
            Rodar testes
          </Button>
        ) : null}
        {!isFunction && simulate && onOpenExecution ? (
          <SimulateDraft
            {...simulate}
            onSimulated={(execution) => (canViewExecutions ? onOpenExecution(execution.id) : setCreated('simulation'))}
          />
        ) : null}
        {submit ? <SubmitForReview {...submit} /> : null}
      </div>
    </>
  );
}
