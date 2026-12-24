import { useState } from 'react';
import { Button, Dialog, DialogClose, Loading, Notice } from '../../../design-system';
import { useDraftEditor } from '../../draft';
import { noVersionText, useSourceColumns, type SourceColumn, type SourceOrigin } from '../../dependencies/origin';
import { counted, listed, ORIGIN_CHANGE_MESSAGE, ORIGIN_CHANGE_TITLE } from './labels';
import { NewSourceLinkFields } from './NewSourceFields';
import { EMPTY_CHOICES, linkPairs, newSourceSetup, NO_PAIR_MESSAGE, NO_PAIR_RESULT_MESSAGE, type NewSourceChoices } from './newSource';
import { locateNode, withDataset, withOrigin, type SourceNode } from './sourceNode';

export interface DatasetChangeDialogProps {
  node: SourceNode;
  /** The origin chosen. */
  target: SourceOrigin;
  /** What the new origin is called: the dataset name or the alias of the dependency. */
  targetName: string;
  /** The columns of the current origin (empty when they could not be read): they say which namesake each one has. */
  before: readonly SourceColumn[];
  onConfirm: (node: SourceNode) => void;
  onCancel: () => void;
  focusOnClose: () => HTMLElement | null | undefined;
}

/** A change from a dataset to another one keeps the namesakes; from or to a result, it erases (E13-44). */
function changesOrigin(node: SourceNode, target: SourceOrigin): boolean {
  return (node.dependency ?? null) !== null || target.dependency !== null;
}

/**
 * "Trocar dataset": the variables the block uses become the ones of the same name, type and places in the new dataset. The dialog reads the
 * new dataset's variables and says, before anything changes, what leaves the block and which links lose their variable.
 * From or to the result of a workflow, "Trocar origem": the links, the filters, the ordering and the output are erased,
 * and a Filtro or a Múltiplo asks for the first link of the new origin (and the ordering of the Múltiplo), as a new block
 * does (D365).
 */
export function DatasetChangeDialog({ node, target, targetName, before, onConfirm, onCancel, focusOnClose }: DatasetChangeDialogProps) {
  const { definition, symbols } = useDraftEditor();
  const [choices, setChoices] = useState<NewSourceChoices>({ mode: node.mode, ...EMPTY_CHOICES });
  const source = useSourceColumns(target);
  const erases = changesOrigin(node, target);
  const title = erases ? ORIGIN_CHANGE_TITLE : 'Trocar dataset';
  const columns = source.columns;
  const next = columns && !erases && target.dataset_id !== null ? withDataset(node, target.dataset_id, before, columns) : null;
  const linked = erases && node.mode !== 'linear';
  const pairs = columns && linked ? linkPairs(symbols, columns, node.id, locateNode(definition, node.id)?.groups ?? []) : [];
  const noPair = source.fromResult ? NO_PAIR_RESULT_MESSAGE : NO_PAIR_MESSAGE;
  const setup = columns && linked ? newSourceSetup(choices, pairs, columns, noPair) : null;
  const replaced =
    columns && erases && typeof setup !== 'string'
      ? withOrigin(node, target, columns, definition, {
          link: setup && setup.mode !== 'linear' ? setup.link : undefined,
          order: setup?.mode === 'multiple' ? setup.order : undefined,
        })
      : null;
  const confirmed = erases ? replaced : (next?.node ?? null);
  const what = source.fromResult ? 'as colunas do resultado' : 'as variáveis do dataset';

  let body;
  let reason: string | undefined;
  if (source.status === 'loading') {
    const loading = `Carregando ${what}`;
    body = <Loading label={loading} rows={2} />;
    reason = loading;
  } else if (source.status === 'unavailable' && source.fromResult) {
    reason = noVersionText(targetName);
    body = <Notice type="warning">{reason}</Notice>;
  } else if (!columns) {
    body = (
      <Notice type="error" actions={<Button onClick={source.refetch}>Tentar de novo</Button>}>
        Não foi possível carregar {what} de {targetName}.
      </Notice>
    );
    reason = source.fromResult ? 'As colunas do resultado não foram carregadas' : 'As variáveis do dataset não foram carregadas';
  } else if (linked) {
    body = <NewSourceLinkFields choices={choices} pairs={pairs} variables={columns} fromResult={source.fromResult} onChange={setChoices} />;
    reason = typeof setup === 'string' ? setup : undefined;
  } else if (!confirmed) {
    body = (
      <Notice type="error">
        O dataset {targetName} não tem variáveis. Crie as variáveis no catálogo para usá-lo numa fonte {node.mode === 'multiple' ? 'múltipla' : 'linear'}.
      </Notice>
    );
    reason = 'O dataset não tem variáveis';
  } else if (erases) {
    body = <p className="fc-source-dialog-text">Você pode desfazer com Ctrl Z.</p>;
  } else {
    const { filters, order, outputs } = next!.dropped;
    const leaving = [
      filters > 0 ? counted(filters, 'filtro', 'filtros') : null,
      order > 0 ? counted(order, 'critério de ordenação', 'critérios de ordenação') : null,
      outputs > 0 ? counted(outputs, 'variável da saída', 'variáveis da saída') : null,
    ].filter((item): item is string => item !== null);
    body = (
      <div className="fc-source-dialog-text">
        <p>O bloco passa a usar as variáveis de mesmo nome e mesmo tipo em {targetName}.</p>
        {leaving.length > 0 ? <p>Sem variável de mesmo nome e mesmo tipo, saem do bloco: {listed(leaving)}.</p> : null}
        {next!.unlinked > 0 ? (
          <p>
            {next!.unlinked === 1
              ? '1 ligação fica sem a variável do dataset e passa a mostrar um problema.'
              : `${counted(next!.unlinked, 'ligação', 'ligações')} ficam sem a variável do dataset e passam a mostrar um problema.`}
          </p>
        ) : null}
        <p>Você pode desfazer com Ctrl Z.</p>
      </div>
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      focusOnClose={focusOnClose}
      title={title}
      actions={
        <>
          <DialogClose>
            <Button>Cancelar</Button>
          </DialogClose>
          <Button
            variant="primary"
            disabledReason={reason}
            onClick={() => {
              if (confirmed) onConfirm(confirmed);
            }}
          >
            {title}
          </Button>
        </>
      }
    >
      {erases ? <p className="fc-source-dialog-text">{ORIGIN_CHANGE_MESSAGE}</p> : null}
      {body}
    </Dialog>
  );
}
