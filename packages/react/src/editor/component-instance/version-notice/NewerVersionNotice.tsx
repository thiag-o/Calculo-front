import { useEffect, useRef, useState } from 'react';
import { Button, Text } from '../../../design-system';
import { SimulationDialog } from '../../../executions';
import { useSession } from '../../../session';
import { useWorkflow } from '../../../workflows';
import type { ComponentNode } from '../../definition';
import { READ_ONLY_REASON, useDraftEditor } from '../../draft';
import { updateNode } from '../../groups';
import { useComponentVersions } from '../properties/queries';
import { withVersion } from '../properties/linking';
import { NewerVersionBadge } from './NewerVersionBadge';
import {
  NOTICE_LABEL,
  SIMULATION_CREATED_TEXT,
  newerVersionText,
  simulateReason,
  simulateWithText,
  updateToText,
  updatedText,
  versionMessageText,
} from './messages';
import { useNewerVersion } from './newerVersion';
import { useComponentSimulation } from './simulation';
import './version-notice.css';

/** Permission to simulate (E11-16): without it **Simular com a v2** is not offered. */
const SIMULATIONS_RUN = 'simulations.run';

export interface NewerVersionNoticeProps {
  /** The instance whose properties are open. */
  node: ComponentNode;
}

/**
 * The strip of a new version (E12-28), in the properties of an instance whose function has a version newer than the pinned
 * one: the version with its date, author and message (from the list of versions), and two actions.
 * **Simular com a v2** (secondary, with `simulations.run` and when the module gave the way to open the panel) opens **Simular**
 * on the saved draft with this swap only for the simulation (E11-16), disabled with the reason while the draft has problems
 * or is saving. **Atualizar para a v2** (primary) pins the new version in the draft like any other edit: one undo step, saved by
 * itself. The notice blocks nothing and is not a problem of the analysis.
 */
export function NewerVersionNotice({ node }: NewerVersionNoticeProps) {
  const newer = useNewerVersion(node.id, node.ref.version);
  const [updatedTo, setUpdatedTo] = useState<number | null>(null);
  if (newer === null) return updatedTo !== null && node.ref.version === updatedTo ? <Updated version={updatedTo} /> : null;
  return <Notice node={node} newer={newer} onUpdated={setUpdatedTo} />;
}

/** The note that takes the place of the strip after the update, so the focus does not fall to the page when the buttons go away. */
function Updated({ version }: { version: number }) {
  const note = useRef<HTMLDivElement>(null);
  useEffect(() => note.current?.focus(), []);
  return (
    <div ref={note} role="status" tabIndex={-1} className="fc-newer-updated">
      <Text as="span" variant="copy-14">
        {updatedText(version)}
      </Text>
    </div>
  );
}

function Notice({
  node,
  newer,
  onUpdated,
}: NewerVersionNoticeProps & { newer: number; onUpdated: (version: number) => void }) {
  const { workflowId, change, readOnly, problems, save } = useDraftEditor();
  const session = useSession();
  const simulation = useComponentSimulation();
  const workflow = useWorkflow(node.ref.workflow_id);
  // The date, the author and the message come from the list of versions. While it loads, or if it fails, the strip says the
  // version it already knows (from the analysis) and keeps both actions: nothing waits for the list.
  const versions = useComponentVersions(node.ref.workflow_id);
  const details = versions.data?.find((version) => version.number === newer) ?? null;
  const simulateButton = useRef<HTMLButtonElement>(null);
  const [simulating, setSimulating] = useState(false);
  // Created without `executions.view`: the panel does not open, and the notice says so (D277).
  const [createdUnseen, setCreatedUnseen] = useState(false);
  const name = workflow.data?.name ?? (node.name || node.id);
  const canSimulate = simulation !== null && session.hasPermission(SIMULATIONS_RUN);

  return (
    <section className="fc-newer-notice" aria-label={NOTICE_LABEL}>
      <div className="fc-newer-notice-text">
        <NewerVersionBadge nodeId={node.id} version={node.ref.version} />
        <Text as="p" variant="copy-14" className="fc-newer-notice-line">
          {newerVersionText(name, newer, details)}
        </Text>
        {details?.message ? (
          <Text as="p" variant="copy-14" emphasis="secondary" className="fc-newer-notice-line">
            {versionMessageText(details.message)}
          </Text>
        ) : null}
      </div>
      <div className="fc-newer-notice-actions">
        {canSimulate ? (
          <Button
            ref={simulateButton}
            size="small"
            disabledReason={simulateReason(problems.length, save.status)}
            onClick={() => {
              setCreatedUnseen(false);
              setSimulating(true);
            }}
          >
            {simulateWithText(newer)}
          </Button>
        ) : null}
        <Button
          size="small"
          variant="primary"
          disabledReason={readOnly ? READ_ONLY_REASON : undefined}
          onClick={() => {
            onUpdated(newer);
            change((current) => updateNode(current, node.id, (item) => (item.type === 'component' ? withVersion(item, newer) : item)));
          }}
        >
          {updateToText(newer)}
        </Button>
      </div>
      {createdUnseen ? (
        <div role="status">
          <Text as="span" variant="copy-14" emphasis="secondary">
            {SIMULATION_CREATED_TEXT}
          </Text>
        </div>
      ) : null}
      {simulating && simulation ? (
        <SimulationDialog
          workflowId={workflowId}
          target={{ kind: 'draft', componentSwaps: [{ nodeId: node.id, name: node.name || node.id, from: node.ref.version, to: newer }] }}
          focusOnClose={simulateButton}
          onClose={() => setSimulating(false)}
          onSimulated={(execution) => {
            setSimulating(false);
            if (simulation.canOpenExecution) simulation.openExecution(execution.id);
            else setCreatedUnseen(true);
          }}
        />
      ) : null}
    </section>
  );
}
