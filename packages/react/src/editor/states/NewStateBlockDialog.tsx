import { useRef, useState } from 'react';
import { Button, Dialog, DialogClose, Loading, Notice, Select } from '../../design-system';
import { READ_ONLY_REASON, useDraftEditor } from '../draft';
import { CHOOSE_STATE_REASON, NEW_BLOCK_CONFIRM, NEW_BLOCK_TITLE, NEW_STATE_OPTION, STATES_ERROR, STATES_LOADING, keyShapeText, stateOptionLabel, typeText } from './labels';
import { useWorkflowStates, type WorkflowState } from './queries';
import { StateDialog } from './StateDialog';
import { newStateBlock, type StateNode } from './stateNode';
import './states.css';

/** The value of "Novo estado…" in the list (a state id is a UUID, so it never takes it). */
const NEW_STATE_VALUE = 'new';

export interface NewStateBlockDialogProps {
  /** Where the new block goes on the canvas. */
  position: { x: number; y: number };
  /** The new block, over the state chosen: the caller includes it in the draft. */
  onCreate: (block: StateNode) => void;
  /** Closed without a block (Cancelar, Esc or "Fechar"). */
  onClose: () => void;
  /** Who gets the focus back when the dialog closes (the "Estado" button of the toolbar). */
  focusOnClose?: () => HTMLElement | null | undefined;
}

/**
 * "Novo bloco de Estado" (E9-22): a state of the workflow (`GET /v1/workflows/{id}/states`) or "Novo estado…", which opens
 * the "Novo estado" dialog and comes back with the new state chosen. The block is born named as the state, with the id
 * suggested by the name, the key linked to the variables of the same name, one output `{id}_depois` = `estado_depois` and
 * the empty rule. "Criar bloco" stays disabled, with the reason, until a state is chosen.
 */
export function NewStateBlockDialog({ position, onCreate, onClose, focusOnClose }: NewStateBlockDialogProps) {
  const { workflowId, definition, readOnly } = useDraftEditor();
  const states = useWorkflowStates(workflowId);
  const [chosen, setChosen] = useState<WorkflowState | null>(null);
  const [creatingState, setCreatingState] = useState(false);
  const select = useRef<HTMLDivElement>(null);

  if (creatingState) {
    return (
      <StateDialog
        focusOnClose={() => select.current?.querySelector<HTMLElement>('[role="combobox"]')}
        onClose={() => setCreatingState(false)}
        onSaved={(state) => {
          setChosen(state);
          setCreatingState(false);
        }}
      />
    );
  }

  const items = states.data ?? [];
  // A state just created may not be in the list yet (it is fetched again): it stays among the options.
  const listed = chosen && !items.some((state) => state.id === chosen.id) ? [...items, chosen] : items;
  const options = [
    ...listed.map((state) => ({ value: state.id, label: stateOptionLabel(state) })),
    ...(readOnly ? [] : [{ value: NEW_STATE_VALUE, label: NEW_STATE_OPTION }]),
  ];

  return (
    <Dialog
      open
      title={NEW_BLOCK_TITLE}
      className="fc-state-dialog"
      focusOnClose={focusOnClose}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={
        <>
          <DialogClose>
            <Button>Cancelar</Button>
          </DialogClose>
          <Button
            variant="primary"
            disabledReason={readOnly ? READ_ONLY_REASON : chosen === null ? CHOOSE_STATE_REASON : undefined}
            onClick={() => {
              if (chosen && !readOnly) onCreate(newStateBlock(definition, chosen, position));
            }}
          >
            {NEW_BLOCK_CONFIRM}
          </Button>
        </>
      }
    >
      <div ref={select} className="fc-state-form">
        {states.isPending ? (
          <Loading label={STATES_LOADING} rows={2} />
        ) : states.isError ? (
          <Notice
            type="error"
            actions={
              <Button size="small" loading={states.isFetching} onClick={() => void states.refetch()}>
                Tentar de novo
              </Button>
            }
          >
            {STATES_ERROR}
          </Notice>
        ) : (
          <Select
            label="Estado"
            value={chosen?.id ?? ''}
            options={options}
            placeholder="Escolha o estado"
            tooltip={chosen ? `${typeText(chosen.value_type, chosen.scale)} · ${keyShapeText(chosen.key)}` : undefined}
            onValueChange={(value) => {
              if (value === NEW_STATE_VALUE) setCreatingState(true);
              else setChosen(listed.find((state) => state.id === value) ?? null);
            }}
          />
        )}
      </div>
    </Dialog>
  );
}
