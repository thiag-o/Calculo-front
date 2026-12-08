import { cleanup, screen, within } from '@testing-library/react';
import type { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSessionData } from '../../session';
import { PublishVersionDialog } from './PublishVersionDialog';
import { ReturnVersionDialog } from './ReturnVersionDialog';
import { VersionScreen } from './VersionScreen';
import {
  APPROVER,
  PUBLISHER,
  V2_APPROVED,
  V2_IN_REVIEW,
  V2_PUBLISHED,
  V2_RETURNED,
  WORKFLOW_ID,
  json,
  renderScreen,
  respondVersion,
  simulateApi,
  versionRoute,
} from './versions.test-support';

// An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) opens, says and closes nothing
// (ADR 0015): the callbacks of Aprovar, Devolver and Publicar versão check the mark, as the one of Enviar para revisão.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A response held until `release`, to clear the session data while the request is on its way. */
function held() {
  let release: (response: Response) => void = () => {};
  const promise = new Promise<Response>((resolve) => (release = resolve));
  return { promise, release };
}

/** The mutation running now settles (success or error) after the session data was cleared: it is read before the clearing. */
async function settled(queryClient: QueryClient, release: () => void) {
  const [mutation] = queryClient.getMutationCache().getAll();
  clearSessionData(queryClient);
  release();
  await vi.waitFor(() => expect(mutation!.state.status).toBe('success'), { timeout: 4000 });
}

describe('Aprovar, Devolver e Publicar: a resposta depois de a sessão mudar', () => {
  it('Aprovar: a resposta tardia não diz que a versão foi aprovada', async () => {
    const api = simulateApi(APPROVER);
    respondVersion(api, V2_IN_REVIEW);
    const answer = held();
    api.respond(`POST ${versionRoute(2, '/approval')}`, answer.promise);
    const { user, queryClient } = renderScreen(<VersionScreen workflowId={WORKFLOW_ID} number={2} onBack={vi.fn()} />);

    await user.click(await screen.findByRole('button', { name: 'Aprovar' }, { timeout: 4000 }));
    await vi.waitFor(() => expect(api.callsTo(`POST ${versionRoute(2, '/approval')}`)).toHaveLength(1));
    await settled(queryClient, () => answer.release(json(V2_APPROVED)));

    expect(screen.queryByText('A v2 foi aprovada.')).not.toBeInTheDocument();
  });

  it('Devolver: a resposta tardia não chama onReturned', async () => {
    const api = simulateApi(APPROVER);
    const answer = held();
    api.respond(`POST ${versionRoute(2, '/return')}`, answer.promise);
    const onReturned = vi.fn();
    const { user, queryClient } = renderScreen(<ReturnVersionDialog version={V2_IN_REVIEW} onClose={vi.fn()} onReturned={onReturned} />);

    const dialog = await screen.findByRole('dialog', { name: /Devolver/ }, { timeout: 4000 });
    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('Falta o teste da loja 3');
    await user.click(within(dialog).getByRole('button', { name: 'Devolver' }));
    await vi.waitFor(() => expect(api.callsTo(`POST ${versionRoute(2, '/return')}`)).toHaveLength(1));
    await settled(queryClient, () => answer.release(json(V2_RETURNED)));

    expect(onReturned).not.toHaveBeenCalled();
  });

  it('Publicar versão: a resposta tardia não chama onPublished', async () => {
    const api = simulateApi(PUBLISHER);
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}`, json({ id: WORKFLOW_ID, published_version: null }));
    const answer = held();
    api.respond(`POST ${versionRoute(2, '/publication')}`, answer.promise);
    const onPublished = vi.fn();
    const { user, queryClient } = renderScreen(<PublishVersionDialog version={V2_APPROVED} onClose={vi.fn()} onPublished={onPublished} />);

    const dialog = await screen.findByRole('dialog', { name: 'Publicar versão' }, { timeout: 4000 });
    await user.click(within(dialog).getByRole('button', { name: 'Publicar versão' }));
    await vi.waitFor(() => expect(api.callsTo(`POST ${versionRoute(2, '/publication')}`)).toHaveLength(1));
    await settled(queryClient, () => answer.release(json(V2_PUBLISHED)));

    expect(onPublished).not.toHaveBeenCalled();
  });
});
