import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Button, Notice } from '../../design-system';
import { isSameSessionData, useSession } from '../../session';
import { TEST_CASES_EDIT } from '../reference-files';
import { ACTION_LABEL, createdText, proposalErrorMessage } from './messages';
import { useProposeTestCase, type TestCaseProposal, type TestCaseProposalSource } from './queries';
import { SaveAsTestDialog } from './SaveAsTestDialog';
import './save-as-test.css';

export interface SaveAsTestProps {
  workflowId: string;
  /** The real record the test comes from: `draft_record` (the "Calcular" by the key) or `execution_record` (the trace drawer). */
  source: TestCaseProposalSource;
  /** Why the action cannot be used for this record (a record that failed, a trace of hashes only): the button says it, disabled. */
  disabledReason?: string;
  /** **Abrir componente** of the dialog, when a component of the draft has no version; only where there is a route to it. */
  onOpenComponent?: (workflowId: string) => void;
}

/**
 * **Salvar como teste** (E10-29): the secondary action that asks the API for the line of a test from a real record and opens
 * the dialog with it. Only with `test_cases.edit` (the caller checks the other permission of its place, like `traces.view` in
 * the drawer). The refusals of the proposal (`409 trace_lacks_items`, `record_not_ok`, …) are said under the button with the
 * text of the API, without the dialog. On close the focus goes back to the button. Mount it with a `key` of the record, so
 * another record starts without the notes of the previous one. Needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function SaveAsTest({ workflowId, source, disabledReason, onOpenComponent }: SaveAsTestProps) {
  const queryClient = useQueryClient();
  const session = useSession();
  const propose = useProposeTestCase(workflowId);
  const button = useRef<HTMLButtonElement>(null);
  const [proposal, setProposal] = useState<TestCaseProposal | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  if (!session.hasPermission(TEST_CASES_EDIT)) return null;

  function ask() {
    if (propose.isPending) return;
    propose.reset();
    setCreated(null);
    propose.mutate(source, {
      onSuccess: (proposed, _source, mark) => {
        if (isSameSessionData(queryClient, mark)) setProposal(proposed);
      },
    });
  }

  return (
    <div className="fc-save-as-test">
      <Button ref={button} size="small" loading={propose.isPending} disabledReason={disabledReason} showReason="beside" onClick={ask}>
        {ACTION_LABEL}
      </Button>
      {propose.isError ? <Notice type="error">{proposalErrorMessage(propose.error)}</Notice> : null}
      {created ? <Notice type="success">{created}</Notice> : null}
      {proposal ? (
        <SaveAsTestDialog
          workflowId={workflowId}
          proposal={proposal}
          focusOnClose={button}
          onOpenComponent={onOpenComponent}
          onClose={() => setProposal(null)}
          onSaved={(saved) => {
            setProposal(null);
            setCreated(createdText(saved.name));
          }}
        />
      ) : null}
    </div>
  );
}
