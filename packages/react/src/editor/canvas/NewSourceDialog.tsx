import { useState } from 'react';
import { useDatasetVariables, type Dataset, type Variable } from '../../catalog';
import { Button, Dialog, DialogClose, Loading, Notice, Text } from '../../design-system';
import { useDraftEditor } from '../draft';
import {
  EMPTY_CHOICES,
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

export interface NewSourceDialogProps {
  /**
   * The dataset is chosen, its variables are in and, in the Filtro and the Múltiplo, the first link (and the Múltiplo's
   * ordering) is chosen: the Fonte block is included over them, in the mode of `setup`.
   */
  onCreate: (dataset: Dataset, variables: readonly Variable[], setup: NewSourceSetup) => void;
  onClose: () => void;
  /** Who gets the focus back when the dialog closes (the "Fonte" button). */
  focusOnClose?: () => HTMLElement | null | undefined;
  /** The mode chosen when the dialog opens. Default: Linear. */
  initialMode?: SourceMode;
}

/**
 * The "Fonte" button of the toolbar (E5-18, E8-18, D49): the mode (Linear | Múltiplo | Filtro) and a dataset of the
 * catalog, with at least one variable. A Filtro or a Múltiplo also needs its first link, only between variables of the
 * same type, and a Múltiplo its ordering: "Incluir Fonte" waits until everything is chosen. Without a pair of the same
 * type, the dialog says so and does not include the block.
 */
export function NewSourceDialog({ onCreate, onClose, focusOnClose, initialMode = 'linear' }: NewSourceDialogProps) {
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [choices, setChoices] = useState<NewSourceChoices>({ mode: initialMode, ...EMPTY_CHOICES });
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
        {dataset === null ? (
          <DatasetSearch
            value={null}
            path={null}
            autoFocus
            onChoose={(chosen) => {
              setDataset(chosen);
              setChoices((current) => ({ mode: current.mode, ...EMPTY_CHOICES }));
            }}
          />
        ) : (
          <ChosenDataset dataset={dataset} choices={choices} onChoices={setChoices} onChange={() => setDataset(null)} onCreate={onCreate} />
        )}
      </div>
    </Dialog>
  );
}

interface ChosenDatasetProps {
  dataset: Dataset;
  choices: NewSourceChoices;
  onChoices: (choices: NewSourceChoices) => void;
  onChange: () => void;
  onCreate: NewSourceDialogProps['onCreate'];
}

/** The dataset chosen: its variables load, then the link and the ordering the mode needs; "Incluir Fonte" waits for them. */
function ChosenDataset({ dataset, choices, onChoices, onChange, onCreate }: ChosenDatasetProps) {
  const { symbols } = useDraftEditor();
  const variables = useDatasetVariables(dataset.id);
  if (variables.isPending) return <Loading label="Carregando as variáveis do dataset" rows={3} />;
  if (variables.isError) {
    return (
      <Notice
        type="error"
        title={NEW_SOURCE_VARIABLES_ERROR}
        actions={
          <>
            <Button size="small" loading={variables.isFetching} onClick={() => void variables.refetch()}>
              Tentar de novo
            </Button>
            <Button size="small" variant="ghost" onClick={onChange}>
              Trocar dataset
            </Button>
          </>
        }
      >
        Tente de novo ou escolha outro dataset.
      </Notice>
    );
  }
  const empty = variables.data.length === 0;
  const pairs = linkPairs(symbols, variables.data);
  const setup = empty ? NO_VARIABLES[choices.mode] : newSourceSetup(choices, pairs, variables.data);
  return (
    <>
      <Text as="p" variant="label-13">
        {newSourceDatasetText(dataset.name, variables.data.length)}
      </Text>
      {empty ? (
        <Notice type="warning">{NO_VARIABLES[choices.mode]}</Notice>
      ) : (
        <NewSourceLinkFields choices={choices} pairs={pairs} variables={variables.data} onChange={onChoices} />
      )}
      <div className="fc-canvas-new-source-actions">
        <Button variant="ghost" onClick={onChange}>
          Trocar dataset
        </Button>
        <Button
          variant="primary"
          disabledReason={typeof setup === 'string' ? setup : undefined}
          onClick={() => {
            if (typeof setup !== 'string') onCreate(dataset, variables.data, setup);
          }}
        >
          {NEW_SOURCE_CONFIRM}
        </Button>
      </div>
    </>
  );
}
