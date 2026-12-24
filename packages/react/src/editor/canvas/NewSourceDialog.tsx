import { useState } from 'react';
import { Button, Dialog, DialogClose, Loading, Notice, Text } from '../../design-system';
import { noVersionText, OriginField, useSourceColumns, type SourceColumn, type SourceOrigin } from '../dependencies/origin';
import { useDraftEditor } from '../draft';
import {
  EMPTY_CHOICES,
  NO_PAIR_RESULT_MESSAGE,
  NewSourceLinkFields,
  SourceModeChoice,
  linkPairs,
  newSourceSetup,
  type NewSourceChoices,
  type NewSourceSetup,
  type SourceMode,
} from '../sources';
import { DatasetSearch } from '../sources/batch-source';
import {
  NEW_SOURCE_CONFIRM,
  NEW_SOURCE_DESCRIPTION,
  NEW_SOURCE_NO_VARIABLES,
  NEW_SOURCE_TITLE,
  NEW_SOURCE_VARIABLES_ERROR,
  newSourceDatasetText,
} from './messages';

/** A dataset without variables cannot bring rows nor be linked (the text of the Linear stays the one of `messages`). */
const NO_VARIABLES: Readonly<Record<SourceMode, string>> = {
  linear: NEW_SOURCE_NO_VARIABLES,
  multiple: 'Este dataset não tem variáveis. Crie as variáveis no catálogo para incluir uma Fonte Múltiplo.',
  filter: 'Este dataset não tem variáveis. Crie as variáveis no catálogo para incluir uma Fonte Filtro.',
};

/** The origin chosen, and what it is called: the dataset name or the alias of the dependency. */
interface Chosen {
  origin: SourceOrigin;
  name: string;
}

export interface NewSourceDialogProps {
  /**
   * The origin is chosen (a dataset or the result of a dependency), its columns are in and, in the Filtro and the Múltiplo,
   * the first link (and the Múltiplo's ordering) is chosen: the Fonte block is included over them, in the mode of `setup`.
   */
  onCreate: (origin: SourceOrigin, columns: readonly SourceColumn[], setup: NewSourceSetup) => void;
  onClose: () => void;
  /** Who gets the focus back when the dialog closes (the "Fonte" button). */
  focusOnClose?: () => HTMLElement | null | undefined;
  /** The mode chosen when the dialog opens. Default: Linear. */
  initialMode?: SourceMode;
}

/**
 * The "Fonte" button of the toolbar (E5-18, E8-18, D49): the mode (Linear | Múltiplo | Filtro) and the origin, a dataset of
 * the catalog or the result of a workflow (E13-44), with at least one column. A Filtro or a Múltiplo also needs its first
 * link, only between variables of the same type, and a Múltiplo its ordering: "Incluir Fonte" waits until everything is
 * chosen. Without a pair of the same type, the dialog says so and does not include the block.
 */
export function NewSourceDialog({ onCreate, onClose, focusOnClose, initialMode = 'linear' }: NewSourceDialogProps) {
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [choices, setChoices] = useState<NewSourceChoices>({ mode: initialMode, ...EMPTY_CHOICES });
  const choose = (next: Chosen) => {
    setChosen(next);
    setChoices((current) => ({ mode: current.mode, ...EMPTY_CHOICES }));
  };
  return (
    <Dialog
      open
      title={NEW_SOURCE_TITLE}
      description={NEW_SOURCE_DESCRIPTION}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      focusOnClose={focusOnClose}
      actions={
        <DialogClose>
          <Button variant="secondary">Cancelar</Button>
        </DialogClose>
      }
    >
      <div className="fc-canvas-new-source">
        <SourceModeChoice value={choices.mode} onChange={(mode) => setChoices((current) => ({ ...current, mode }))} />
        {chosen === null ? (
          <OriginField
            source={{ dataset_id: null }}
            onChange={(origin) => choose({ origin, name: origin.dependency ?? '' })}
            dataset={
              <DatasetSearch
                value={null}
                path={null}
                autoFocus
                onChoose={(dataset) => choose({ origin: { dataset_id: dataset.id, dependency: null }, name: dataset.name })}
              />
            }
          />
        ) : (
          <ChosenOrigin chosen={chosen} choices={choices} onChoices={setChoices} onChange={() => setChosen(null)} onCreate={onCreate} />
        )}
      </div>
    </Dialog>
  );
}

interface ChosenOriginProps {
  chosen: Chosen;
  choices: NewSourceChoices;
  onChoices: (choices: NewSourceChoices) => void;
  onChange: () => void;
  onCreate: NewSourceDialogProps['onCreate'];
}

/** The origin chosen: its columns load, then the link and the ordering the mode needs; "Incluir Fonte" waits for them. */
function ChosenOrigin({ chosen, choices, onChoices, onChange, onCreate }: ChosenOriginProps) {
  const { symbols } = useDraftEditor();
  const source = useSourceColumns(chosen.origin);
  const { fromResult } = source;
  const change = fromResult ? 'Trocar origem' : 'Trocar dataset';
  const columns = source.columns;
  if (source.status === 'loading') {
    return <Loading label={fromResult ? 'Carregando as colunas do resultado' : 'Carregando as variáveis do dataset'} rows={3} />;
  }
  if (source.status === 'unavailable' && fromResult) {
    return (
      <Notice
        type="warning"
        actions={
          <Button size="small" variant="ghost" onClick={onChange}>
            {change}
          </Button>
        }
      >
        {noVersionText(chosen.name)}
      </Notice>
    );
  }
  if (!columns) {
    return (
      <Notice
        type="error"
        title={fromResult ? 'Não foi possível carregar as colunas do resultado.' : NEW_SOURCE_VARIABLES_ERROR}
        actions={
          <>
            <Button size="small" onClick={source.refetch}>
              Tentar de novo
            </Button>
            <Button size="small" variant="ghost" onClick={onChange}>
              {change}
            </Button>
          </>
        }
      >
        {fromResult ? 'Tente de novo ou escolha outra origem.' : 'Tente de novo ou escolha outro dataset.'}
      </Notice>
    );
  }
  const empty = columns.length === 0;
  const pairs = linkPairs(symbols, columns);
  const setup = empty ? NO_VARIABLES[choices.mode] : newSourceSetup(choices, pairs, columns, fromResult ? NO_PAIR_RESULT_MESSAGE : undefined);
  return (
    <>
      <Text as="p" variant="label-13">
        {fromResult ? `${chosen.name} · ${columns.length} ${columns.length === 1 ? 'coluna' : 'colunas'}` : newSourceDatasetText(chosen.name, columns.length)}
      </Text>
      {empty ? (
        <Notice type="warning">{NO_VARIABLES[choices.mode]}</Notice>
      ) : (
        <NewSourceLinkFields choices={choices} pairs={pairs} variables={columns} fromResult={fromResult} onChange={onChoices} />
      )}
      <div className="fc-canvas-new-source-actions">
        <Button variant="ghost" onClick={onChange}>
          {change}
        </Button>
        <Button
          variant="primary"
          disabledReason={typeof setup === 'string' ? setup : undefined}
          onClick={() => {
            if (typeof setup !== 'string') onCreate(chosen.origin, columns, setup);
          }}
        >
          {NEW_SOURCE_CONFIRM}
        </Button>
      </div>
    </>
  );
}
