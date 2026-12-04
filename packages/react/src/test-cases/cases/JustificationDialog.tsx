import { useId, type ReactNode } from 'react';
import { Button, Dialog, DialogClose, FieldMessage, Label, type DialogProps } from '../../design-system';
import { JUSTIFICATION_MAX_LENGTH, JUSTIFICATION_REQUIRED } from './messages';

export interface JustificationDialogProps {
  /** Title (heading-16): "Justificativa da mudança" or "Apagar teste". */
  title: string;
  /** What the justification is for. */
  description: ReactNode;
  /** The main action, verb + object ("Salvar teste", "Apagar teste"). */
  confirmLabel: string;
  /** The dangerous action is red (estilos.md §7.7). */
  danger?: boolean;
  /** The justification as typed (kept by the caller, so a failed try does not lose it). */
  value: string;
  onChange: (value: string) => void;
  /** Called with the justification without the spaces of the ends. */
  onConfirm: (justification: string) => void;
  /** Called on close without confirming (Cancelar, Esc or "Fechar"). Never while the request is on its way. */
  onClose: () => void;
  /** The request is on its way: the dialog is locked until the answer (ADR 0064). */
  pending: boolean;
  /** Why "Cancelar" waits while the request is on its way. */
  pendingReason: string;
  /** The error of the last try (a note below the field). */
  error?: ReactNode;
  focusOnClose?: DialogProps['focusOnClose'];
}

/**
 * The confirmation with a reason (estilos.md §7.7, E10-27): 12px radius, heading-16 title and the **Justificativa** field,
 * required (no blank text, ADR 0121), up to 500 characters with the counter. The main button says why it is disabled, beside
 * it. Asked when the expected output of a test changes and always when a test is deleted.
 */
export function JustificationDialog({
  title,
  description,
  confirmLabel,
  danger = false,
  value,
  onChange,
  onConfirm,
  onClose,
  pending,
  pendingReason,
  error,
  focusOnClose,
}: JustificationDialogProps) {
  const formId = useId();
  const fieldId = useId();
  const countId = useId();
  const trimmed = value.trim();

  return (
    <Dialog
      open
      title={title}
      description={description}
      focusOnClose={focusOnClose}
      className="fc-test-case-justification"
      onOpenChange={(open) => {
        // Locked while the request is on its way: closing now would hide its answer.
        if (!open && !pending) onClose();
      }}
      actions={
        <>
          <DialogClose>
            <Button disabledReason={pending ? pendingReason : undefined}>Cancelar</Button>
          </DialogClose>
          <Button
            variant={danger ? 'danger' : 'primary'}
            type="submit"
            form={formId}
            loading={pending}
            disabledReason={trimmed === '' ? JUSTIFICATION_REQUIRED : undefined}
            showReason="beside"
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="fc-test-case-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (trimmed === '' || pending) return;
          onConfirm(trimmed);
        }}
      >
        <div className="fc-field">
          <Label htmlFor={fieldId}>Justificativa</Label>
          <textarea
            id={fieldId}
            className="fc-test-case-textarea"
            rows={3}
            maxLength={JUSTIFICATION_MAX_LENGTH}
            value={value}
            aria-required="true"
            aria-describedby={countId}
            onChange={(event) => onChange(event.target.value)}
          />
          <FieldMessage id={countId}>{`${value.length}/${JUSTIFICATION_MAX_LENGTH} caracteres`}</FieldMessage>
        </div>
        {error}
      </form>
    </Dialog>
  );
}
