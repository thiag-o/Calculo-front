import * as RadixDialog from '@radix-ui/react-dialog';
import { useRef } from 'react';
import { ApiError } from '../../api';
import { Badge, Button, Loading, Notice, Skeleton, Text, useFluxoPortal } from '../../design-system';
import { dateTime } from './format';
import { CloseIcon } from './icons';
import { useTestCaseChanges, type TestCase, type TestCaseChange } from './queries';

/** The word of each kind of change (E10-27). */
const KIND_LABEL: Record<TestCaseChange['kind'], string> = {
  created: 'Criado',
  imported: 'Importado',
  updated: 'Alterado',
  deleted: 'Apagado',
};

export interface TestCaseHistoryProps {
  workflowId: string;
  /** The test whose history is open; `null` closes the drawer. */
  test: TestCase | null;
  onClose: () => void;
  /** Who gets the focus back on close (the "…" of the row); a function, read only on close. */
  focusOnClose?: () => HTMLElement | null | undefined;
}

/**
 * **Ver histórico** (E10-27): the side drawer with the changes of a test, newest first (created, imported, changed,
 * deleted), with the line before and after, "saída esperada alterada" (amber badge), the justification, who and when; 50 per
 * page with **Carregar mais**. Modal: the focus stays inside, Esc and "Fechar" close and the focus goes back to the row. The
 * portal sits in the module root (ADR 0011).
 */
export function TestCaseHistory({ workflowId, test, onClose, focusOnClose }: TestCaseHistoryProps) {
  const portal = useFluxoPortal();
  const panel = useRef<HTMLDivElement>(null);
  return (
    <RadixDialog.Root open={test !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      {portal && test !== null ? (
        <RadixDialog.Portal container={portal}>
          <RadixDialog.Overlay className="fc-test-case-drawer-backdrop" />
          <RadixDialog.Content
            ref={panel}
            className="fc-test-case-drawer"
            aria-describedby={undefined}
            onOpenAutoFocus={(event) => {
              // The focus goes to the drawer itself, not to "Fechar": its tooltip would open on focus and the first Esc would
              // close the tooltip, not the drawer (as in the Dialog of the design system).
              event.preventDefault();
              panel.current?.focus();
            }}
            onCloseAutoFocus={(event) => {
              // Without a Radix trigger, the focus would be lost: it goes back to the row that opened the drawer.
              const target = focusOnClose?.();
              if (!target?.isConnected) return;
              event.preventDefault();
              target.focus();
            }}
          >
            <div className="fc-test-case-drawer-header">
              <div className="fc-test-case-drawer-title">
                <RadixDialog.Title asChild>
                  <Text as="h2" variant="heading-16">
                    Histórico do teste
                  </Text>
                </RadixDialog.Title>
                <Text as="p" variant="label-13" emphasis="secondary" className="fc-test-case-wrap">
                  {test.name}
                </Text>
              </div>
              <RadixDialog.Close asChild>
                <Button iconOnly variant="ghost" size="small" label="Fechar" icon={<CloseIcon />} />
              </RadixDialog.Close>
            </div>
            <div className="fc-test-case-drawer-body">
              <Changes workflowId={workflowId} testId={test.id} />
            </div>
          </RadixDialog.Content>
        </RadixDialog.Portal>
      ) : null}
    </RadixDialog.Root>
  );
}

function Changes({ workflowId, testId }: { workflowId: string; testId: string }) {
  const query = useTestCaseChanges(workflowId, testId);
  const changes = query.data;

  if (query.isPending) {
    return (
      <Loading label="Carregando o histórico do teste">
        <div className="fc-test-case-drawer-skeleton">
          <Skeleton width="40%" />
          <Skeleton width="100%" />
          <Skeleton width="90%" />
          <Skeleton width="60%" />
        </div>
      </Loading>
    );
  }
  if (!changes) {
    return (
      <Notice
        type="error"
        title="Não foi possível carregar o histórico"
        actions={
          <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
            Tentar de novo
          </Button>
        }
      >
        {query.error instanceof ApiError ? query.error.message : 'Tente de novo em instantes.'}
      </Notice>
    );
  }
  if (changes.length === 0) {
    return (
      <Text as="p" variant="label-14" emphasis="secondary">
        Nenhuma mudança registrada neste teste.
      </Text>
    );
  }
  return (
    <>
      <ol className="fc-test-case-changes" aria-label="Mudanças do teste">
        {changes.map((change) => (
          <ChangeItem key={change.id} change={change} />
        ))}
      </ol>
      {query.hasNextPage ? (
        <div className="fc-test-case-changes-more">
          <Button size="small" loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
            Carregar mais
          </Button>
        </div>
      ) : null}
      {query.isFetchNextPageError ? (
        <Notice type="error" title="Não foi possível carregar mais mudanças">
          {query.error instanceof ApiError ? query.error.message : 'Tente de novo em instantes.'}
        </Notice>
      ) : null}
    </>
  );
}

function ChangeItem({ change }: { change: TestCaseChange }) {
  const { before, after } = change;
  const renamed = before !== null && after !== null && before.name !== after.name;
  const lineChanged = before !== null && after !== null && before.line !== after.line;
  const shown = after ?? before;
  return (
    <li className="fc-test-case-change">
      <div className="fc-test-case-change-top">
        <Text variant="label-14" medium>
          {KIND_LABEL[change.kind]}
        </Text>
        {change.expected_changed ? <Badge tone="amber">saída esperada alterada</Badge> : null}
      </div>
      <Text as="p" variant="label-13" emphasis="secondary">
        {`${change.by.name} · ${dateTime(change.at)}`}
      </Text>
      <dl className="fc-test-case-values">
        {renamed ? (
          <div className="fc-test-case-value">
            <dt>Nome</dt>
            <dd className="fc-test-case-wrap">{`${before.name} → ${after.name}`}</dd>
          </div>
        ) : null}
        {lineChanged ? (
          <>
            <div className="fc-test-case-value">
              <dt>Antes</dt>
              <dd className="fc-test-case-mono">{before.line}</dd>
            </div>
            <div className="fc-test-case-value">
              <dt>Depois</dt>
              <dd className="fc-test-case-mono">{after.line}</dd>
            </div>
          </>
        ) : shown ? (
          <div className="fc-test-case-value">
            <dt>Linha</dt>
            <dd className="fc-test-case-mono">{shown.line}</dd>
          </div>
        ) : null}
      </dl>
      {change.justification ? (
        <div className="fc-test-case-justification-note">
          <Text as="p" variant="label-12" emphasis="secondary">
            Justificativa
          </Text>
          <Text as="p" variant="label-14" className="fc-test-case-wrap">
            {change.justification}
          </Text>
        </div>
      ) : null}
    </li>
  );
}
