import { useRef, useState } from 'react';
import { Button, Menu, type MenuItem } from '../../design-system';
import { SimulationDialog, type SimulationDialogProps } from '../../executions';
import { SimulateDialog, useReferenceFiles, type ReferenceFile, type Simulation } from '../../test-cases';
import { isNoPermission } from './messages';

/** The choice that simulates against what was delivered, without a file (E11-16). */
export const AGAINST_DELIVERED_LABEL = 'Contra o que foi entregue';
/** The choice that simulates against a reference file (E10-30): with files, one item per file; without, this one, disabled. */
export const WITH_REFERENCE_FILE_LABEL = 'Com arquivo de referência';
/** Why "Com arquivo de referência" is disabled (D62 and estilos.md §14). */
export const NO_FILES_REASON = 'Envie um arquivo de referência na tela Testes.';
const LOADING_FILES_REASON = 'Aguarde a lista de arquivos de referência';
const FILES_ERROR_REASON = 'Não foi possível ler os arquivos de referência. Recarregue a tela.';
const FILES_NO_PERMISSION_REASON = 'Você não tem permissão para ver os arquivos de referência. Peça acesso a um Admin.';

export interface SimulateVersionProps {
  workflowId: string;
  version: number;
  /** Called with the new simulation (`pending`): the screen opens its panel. */
  onSimulated: (simulation: Simulation) => void;
}

/** What is open: the dialog without a file, or the one of a reference file. */
type Choice = { kind: 'delivered' } | { kind: 'file'; file: ReferenceFile } | null;

/**
 * **Simular** on a version (E11-16, E10-30, D62): a secondary button that opens the choice "Contra o que foi entregue" (the
 * dialog of `executions`, with the target `version`) or, with a reference file, the name of the file (the `SimulateDialog`
 * of `test-cases`, newest file first as the API lists them). Without any file, "Com arquivo de referência" is disabled with
 * "Envie um arquivo de referência na tela Testes.". The caller shows it only with `simulations.run` or `workflows.edit`.
 */
export function SimulateVersion({ workflowId, version, onSimulated }: SimulateVersionProps) {
  const files = useReferenceFiles(workflowId);
  const [choice, setChoice] = useState<Choice>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  const items: MenuItem[] = [{ label: AGAINST_DELIVERED_LABEL, onSelect: () => setChoice({ kind: 'delivered' }) }, { type: 'separator' }];
  if (files.data && files.data.length > 0) {
    for (const file of files.data) {
      items.push({ label: file.name, onSelect: () => setChoice({ kind: 'file', file }) });
    }
  } else {
    const reason = files.isPending
      ? LOADING_FILES_REASON
      : files.isError
        ? isNoPermission(files.error)
          ? FILES_NO_PERMISSION_REASON
          : FILES_ERROR_REASON
        : NO_FILES_REASON;
    items.push({ label: WITH_REFERENCE_FILE_LABEL, onSelect: () => undefined, disabledReason: reason });
  }

  const done: SimulationDialogProps['onSimulated'] = (execution) => {
    setChoice(null);
    onSimulated(execution);
  };

  return (
    <>
      <Menu align="start" trigger={<Button ref={trigger}>Simular</Button>} items={items} />
      {choice?.kind === 'delivered' ? (
        <SimulationDialog
          workflowId={workflowId}
          target={{ kind: 'version', number: version }}
          focusOnClose={trigger}
          onClose={() => setChoice(null)}
          onSimulated={done}
        />
      ) : null}
      {choice?.kind === 'file' ? (
        <SimulateDialog
          workflowId={workflowId}
          file={choice.file}
          version={version}
          focusOnClose={trigger}
          onClose={() => setChoice(null)}
          onSimulated={done}
        />
      ) : null}
    </>
  );
}
