import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Button, Notice, useFluxoPortal } from '../../design-system';
import type { ComponentizedGroup } from './DraftEditor';
import { testCasesRenamedText } from './messages';
import './componentized-toast.css';

/** The toast goes away by itself after this long (ms); "Fechar" takes it away sooner. */
export const TOAST_MS = 8000;

export interface ComponentizedToastProps {
  info: ComponentizedGroup;
  onDismiss: () => void;
}

/**
 * "2 testes passaram a usar nomes como grp_pontuacao.fator." (E12-27): shown when the componentization renamed the inputs
 * of tests. A note in the module's portal (never in `body`, ADR 0002), announced without interrupting.
 */
export function ComponentizedToast({ info, onDismiss }: ComponentizedToastProps) {
  const portal = useFluxoPortal();
  useEffect(() => {
    const timer = setTimeout(onDismiss, TOAST_MS);
    return () => clearTimeout(timer);
  }, [info, onDismiss]);
  if (portal === null) return null;
  return createPortal(
    <Notice
      type="success"
      className="fc-componentized-toast"
      actions={
        <Button size="small" variant="ghost" onClick={onDismiss}>
          Fechar
        </Button>
      }
    >
      {testCasesRenamedText(info.testCasesRenamed, info.example)}
    </Notice>,
    portal,
  );
}
