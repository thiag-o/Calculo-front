import { useRef, useState } from 'react';
import { Button, Menu } from '../../design-system';
import { isNoPermission } from './messages';
import { SimulateDialog, useReferenceFiles, type ReferenceFile, type Simulation } from '../../test-cases';

/** Why **Simular** is disabled (D62 and estilos.md §14). */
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

/**
 * **Simular** on a version (E10-30, D62): a secondary button that opens a menu of the reference files of the workflow, newest
 * first as the API lists them; the one picked opens the `SimulateDialog` of `test-cases` with the target `version`. Without
 * any file it is disabled with "Envie um arquivo de referência na tela Testes.". The caller shows it only with
 * `simulations.run` or `workflows.edit`.
 */
export function SimulateVersion({ workflowId, version, onSimulated }: SimulateVersionProps) {
  const files = useReferenceFiles(workflowId);
  const [file, setFile] = useState<ReferenceFile | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  let button;
  if (files.data && files.data.length > 0) {
    button = (
      <Menu
        align="start"
        trigger={<Button ref={trigger}>Simular</Button>}
        items={files.data.map((item) => ({ label: item.name, onSelect: () => setFile(item) }))}
      />
    );
  } else {
    const reason = files.isPending
      ? LOADING_FILES_REASON
      : files.isError
        ? isNoPermission(files.error)
          ? FILES_NO_PERMISSION_REASON
          : FILES_ERROR_REASON
        : NO_FILES_REASON;
    button = (
      <Button disabledReason={reason} showReason="beside">
        Simular
      </Button>
    );
  }

  return (
    <>
      {button}
      {file ? (
        <SimulateDialog
          workflowId={workflowId}
          file={file}
          version={version}
          focusOnClose={trigger}
          onClose={() => setFile(null)}
          onSimulated={(simulation) => {
            setFile(null);
            onSimulated(simulation);
          }}
        />
      ) : null}
    </>
  );
}
