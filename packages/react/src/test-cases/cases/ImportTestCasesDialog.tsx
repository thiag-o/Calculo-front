import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Button, Dialog, DialogClose, Label, Notice, Text, type DialogProps } from '../../design-system';
import { isSameSessionData } from '../../session';
import { TXT_ACCEPT } from './format';
import { FILE_REQUIRED, IMPORTING_REASON, clientImportError, importError } from './messages';
import { useImportTestCases, type TestCaseImport } from './queries';

/** The format of the file (E10-9), shown in the dialog with an example. */
export const IMPORT_FORMAT_HELP =
  'Um arquivo .txt (UTF-8, até 1 MB) com um teste por linha: o nome entre aspas depois de teste, as entradas, => e as saídas esperadas, com ponto decimal. Linhas vazias e as que começam com # são ignoradas. Os testes importados são do cliente e guardam o nome e o SHA-256 do arquivo.';
export const IMPORT_EXAMPLE = 'teste "PE com 2 unidades" valor_item = 300.00; quantidade = 2 => pontos = 16.50';

export interface ImportTestCasesDialogProps {
  workflowId: string;
  /** Called on close without importing (Cancelar, Esc or "Fechar"). Never while the file is sent. */
  onClose: () => void;
  /** Called with the tests created and the file; the caller closes the dialog. */
  onImported: (result: TestCaseImport) => void;
  focusOnClose?: DialogProps['focusOnClose'];
}

/**
 * **Importar testes** (E10-27): the help of the format with an example, the choice of the `.txt` file (checked in the
 * browser: only `.txt`, up to 1 MB) and the import. All or nothing: a `422 invalid_test_file` lists the refused lines
 * ("Linha 3: …") and nothing changes. Locked while the file is sent (ADR 0064). Mount it only while open.
 */
export function ImportTestCasesDialog({ workflowId, onClose, onImported, focusOnClose }: ImportTestCasesDialogProps) {
  const formId = useId();
  const inputId = useId();
  const helpId = useId();
  const queryClient = useQueryClient();
  const importing = useImportTestCases(workflowId);
  const [file, setFile] = useState<File | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  // A new key empties the file input: after a refused file, the person chooses again (even the same file, once fixed).
  const [inputKey, setInputKey] = useState(0);
  const pending = importing.isPending;
  const failure = clientError ? { message: clientError, lines: [] } : importing.isError ? importError(importing.error) : null;

  function choose(files: FileList | null) {
    importing.reset();
    const chosen = files?.[0] ?? null;
    if (!chosen) {
      setFile(null);
      setClientError(null);
      return;
    }
    const problem = clientImportError(chosen);
    setFile(problem ? null : chosen);
    setClientError(problem ?? null);
  }

  return (
    <Dialog
      open
      title="Importar testes"
      description="Traga os casos do cliente de um arquivo de texto. Se alguma linha tiver problema, nada é importado."
      focusOnClose={focusOnClose}
      className="fc-test-case-import"
      onOpenChange={(open) => {
        // Locked while the file is sent: closing now would hide the answer.
        if (!open && !pending) onClose();
      }}
      actions={
        <>
          <DialogClose>
            <Button disabledReason={pending ? IMPORTING_REASON : undefined}>Cancelar</Button>
          </DialogClose>
          <Button
            variant="primary"
            type="submit"
            form={formId}
            loading={pending}
            disabledReason={file ? undefined : FILE_REQUIRED}
            showReason="beside"
          >
            Importar testes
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
          if (!file || pending) return;
          importing.mutate(file, {
            // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) shows nothing (ADR 0015).
            onSuccess: (result, _file, mark) => {
              if (isSameSessionData(queryClient, mark)) onImported(result);
            },
            onError: () => {
              setFile(null);
              setInputKey((key) => key + 1);
            },
          });
        }}
      >
        <div className="fc-test-case-import-help" id={helpId}>
          <Text as="p" variant="label-13" emphasis="secondary">
            {IMPORT_FORMAT_HELP}
          </Text>
          <Text as="p" variant="label-13" emphasis="secondary">
            Exemplo:
          </Text>
          <code className="fc-test-case-example">{IMPORT_EXAMPLE}</code>
        </div>
        <div className="fc-field">
          <Label htmlFor={inputId}>Arquivo de testes (.txt)</Label>
          <input
            key={inputKey}
            id={inputId}
            type="file"
            accept={TXT_ACCEPT}
            className="fc-test-case-file"
            aria-describedby={helpId}
            aria-invalid={failure ? true : undefined}
            disabled={pending}
            onChange={(event) => choose(event.target.files)}
          />
        </div>
        {failure ? (
          <Notice type="error">
            <p className="fc-test-case-notice-text">{failure.message}</p>
            {failure.lines.length > 0 ? (
              <ul className="fc-test-case-problems" aria-label="Linhas com problema">
                {failure.lines.map((line, index) => (
                  <li key={`${index}-${line}`}>{line}</li>
                ))}
              </ul>
            ) : null}
          </Notice>
        ) : null}
      </form>
    </Dialog>
  );
}
