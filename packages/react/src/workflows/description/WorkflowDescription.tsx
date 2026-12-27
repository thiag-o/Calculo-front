import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, EmptyState, Loading, Notice, Select, Skeleton, Text, type SelectOption } from '../../design-system';
import { isSameSessionData } from '../../session';
import { useWorkflow } from '../queries';
import { DescriptionView } from './DescriptionView';
import { BackIcon, DownloadIcon } from './icons';
import { downloadErrorMessage, isNoPermission, isNotFound, loadErrorMessage } from './messages';
import {
  useDescription,
  useDescriptionVersions,
  useDownloadDescription,
  type DescriptionTarget,
  type MarkdownFile,
  type WorkflowVersion,
} from './queries';
import './description.css';

/** How long the address of the saved file stays alive: some browsers read it only after the click returns. */
const RELEASE_FILE_MS = 30_000;

const STATUS_LABEL: Record<WorkflowVersion['status'], string> = {
  in_review: 'Em revisão',
  approved: 'Aprovada',
  published: 'Publicada',
  superseded: 'Substituída',
  returned: 'Devolvida',
};

const DRAFT_VALUE = 'draft';

function targetValue(target: DescriptionTarget): string {
  return target.kind === 'draft' ? DRAFT_VALUE : `v${target.number}`;
}

function parseTarget(value: string): DescriptionTarget {
  return value === DRAFT_VALUE ? { kind: 'draft' } : { kind: 'version', number: Number(value.slice(1)) };
}

/**
 * The options of the selector (E10-31): "Versão publicada (v2)" first, then "Rascunho", then the other versions, the
 * newest first. Without a published version, the draft is the first option.
 */
function selectorOptions(publishedNumber: number | null, versions: readonly WorkflowVersion[]): SelectOption[] {
  const published: SelectOption[] =
    publishedNumber === null ? [] : [{ value: `v${publishedNumber}`, label: `Versão publicada (v${publishedNumber})` }];
  const others = versions
    .filter((version) => version.number !== publishedNumber)
    .sort((a, b) => b.number - a.number)
    .map((version) => ({ value: `v${version.number}`, label: `v${version.number} · ${STATUS_LABEL[version.status]}` }));
  return [...published, { value: DRAFT_VALUE, label: 'Rascunho' }, ...others];
}

/** Hands the file to the browser through a temporary link inside the module (never in the host page `body`, ADR 0002). */
function saveFile(file: MarkdownFile, host: HTMLElement): string {
  const url = URL.createObjectURL(file.blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.fileName;
  link.hidden = true;
  host.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
  }
  return url;
}

export interface WorkflowDescriptionProps {
  /** The workflow id (`/workflows/:id/description` in the module). */
  workflowId: string;
  /** Goes back to the workflow Overview. With it, the screen shows "Voltar para a visão geral". */
  onBack?: () => void;
  /** Opens a workflow named in the description, at the version of the sentence. With it, the name is a link; without it, plain text. */
  onOpenWorkflow?: (id: string, version: number | null) => void;
}

/**
 * The Description screen of a workflow (E10-31): the target selector (the published version by default; the draft when
 * there is none), the generated description and "Baixar Markdown". Needs `ApiProvider`, `QueryClientProvider` and
 * `FluxoRoot` (the selector list opens in its portal).
 */
export function WorkflowDescription({ workflowId, onBack, onOpenWorkflow }: WorkflowDescriptionProps) {
  const workflow = useWorkflow(workflowId);
  const back = onBack ? (
    <Button variant="ghost" size="small" icon={<BackIcon size={14} />} onClick={onBack} className="fc-description-back">
      Voltar para a visão geral
    </Button>
  ) : null;

  if (!workflow.data && workflow.isError) {
    return (
      <Frame back={back}>
        <Notice
          type="error"
          title={isNotFound(workflow.error) ? 'Workflow não encontrado' : 'Não foi possível abrir a descrição'}
          actions={
            isNotFound(workflow.error) || isNoPermission(workflow.error) ? undefined : (
              <Button size="small" loading={workflow.isFetching} onClick={() => void workflow.refetch()}>
                Tentar de novo
              </Button>
            )
          }
        >
          {loadErrorMessage(workflow.error)}
        </Notice>
      </Frame>
    );
  }
  if (!workflow.data) {
    return (
      <Frame back={back}>
        <DescriptionLoading />
      </Frame>
    );
  }
  return (
    <Frame back={back} name={workflow.data.name}>
      <DescriptionContent
        key={workflowId}
        workflowId={workflowId}
        publishedNumber={workflow.data.published_version?.number ?? null}
        onOpenWorkflow={onOpenWorkflow}
      />
    </Frame>
  );
}

function Frame({ back, name, children }: { back: ReactNode; name?: string; children: ReactNode }) {
  return (
    <div className="fc-description-screen">
      {back}
      <div className="fc-description-heading">
        <Text as="h1" variant="heading-24" className="fc-description-title">
          Descrição
        </Text>
        {name ? (
          <Text as="p" variant="copy-14" emphasis="secondary" className="fc-description-workflow">
            {name}
          </Text>
        ) : null}
      </div>
      {children}
    </div>
  );
}

function DescriptionLoading() {
  return (
    <Loading label="Carregando a descrição">
      <div className="fc-description-loading">
        <Skeleton width="50%" />
        <Skeleton width="30%" />
        <Skeleton width="70%" />
        <Skeleton width="60%" />
      </div>
    </Loading>
  );
}

function DescriptionContent({
  workflowId,
  publishedNumber,
  onOpenWorkflow,
}: {
  workflowId: string;
  publishedNumber: number | null;
  onOpenWorkflow?: (id: string, version: number | null) => void;
}) {
  // The person's choice; until there is one, the published version (the draft when there is none).
  const [chosen, setChosen] = useState<string | null>(null);
  const versions = useDescriptionVersions(workflowId);
  const options = useMemo(() => selectorOptions(publishedNumber, versions.data ?? []), [publishedNumber, versions.data]);
  const fallback = publishedNumber === null ? DRAFT_VALUE : `v${publishedNumber}`;
  // A choice that left the list (the version changed under the screen) goes back to the default.
  const value = chosen !== null && options.some((option) => option.value === chosen) ? chosen : fallback;
  const target = useMemo(() => parseTarget(value), [value]);
  const description = useDescription(workflowId, target);

  return (
    <>
      <div className="fc-description-toolbar">
        <Select label="Versão" options={options} value={value} onValueChange={setChosen} className="fc-description-selector" />
        <DownloadMarkdown key={targetValue(target)} workflowId={workflowId} target={target} />
      </div>
      {description.isError && !description.data ? (
        <Notice
          type="error"
          title="Não foi possível carregar a descrição"
          actions={
            isNotFound(description.error) || isNoPermission(description.error) ? undefined : (
              <Button size="small" loading={description.isFetching} onClick={() => void description.refetch()}>
                Tentar de novo
              </Button>
            )
          }
        >
          {loadErrorMessage(description.error)}
        </Notice>
      ) : !description.data ? (
        <DescriptionLoading />
      ) : description.data.sections.length === 0 ? (
        <EmptyState
          title="Nada para descrever ainda"
          description="Adicione blocos no editor para ver aqui a descrição do fluxo."
        />
      ) : (
        <DescriptionView description={description.data} onOpenWorkflow={onOpenWorkflow} />
      )}
    </>
  );
}

/** "Baixar Markdown": the file the API generates for the selected target, saved with the name of `Content-Disposition`. */
function DownloadMarkdown({ workflowId, target }: { workflowId: string; target: DescriptionTarget }) {
  const host = useRef<HTMLSpanElement>(null);
  const queryClient = useQueryClient();
  const download = useDownloadDescription(workflowId, target);
  const [saved, setSaved] = useState<string | null>(null);
  // The `blob:` addresses still alive: released after RELEASE_FILE_MS, or at once when the screen closes.
  const pending = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const files = pending.current;
    return () => {
      for (const [url, timer] of files) {
        clearTimeout(timer);
        URL.revokeObjectURL(url);
      }
      files.clear();
    };
  }, []);

  function release(url: string) {
    const timer = setTimeout(() => {
      pending.current.delete(url);
      URL.revokeObjectURL(url);
    }, RELEASE_FILE_MS);
    pending.current.set(url, timer);
  }

  function start() {
    setSaved(null);
    download.mutate(undefined, {
      onSuccess: (file, _variables, mark) => {
        // A file of the previous person or tenant is never saved for the next one (ADR 0015).
        if (!isSameSessionData(queryClient, mark) || !host.current) return;
        release(saveFile(file, host.current));
        setSaved(file.fileName);
      },
    });
  }

  return (
    <div className="fc-description-download">
      <span ref={host}>
        <Button variant="secondary" icon={<DownloadIcon />} loading={download.isPending} onClick={start}>
          Baixar Markdown
        </Button>
      </span>
      <span className="fc-visually-hidden" role="status">
        {saved ? `Markdown baixado: ${saved}` : ''}
      </span>
      {download.isError ? (
        <Notice type="error" title="Não foi possível baixar o Markdown">
          {downloadErrorMessage(download.error)}
        </Notice>
      ) : null}
    </div>
  );
}
