import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dataOrError, useApiClient, type Schemas } from '../../api';
import { sessionDataMark } from '../../session';
import { workflowKey } from '../queries';

/** The generated description of a definition (generated from the contract). */
export type Description = Schemas['Description'];
/** The text diff between two definitions (generated from the contract). */
export type DescriptionDiff = Schemas['DescriptionDiff'];
export type DiffChange = Schemas['DiffChange'];
export type DescriptionSegment = Schemas['DescriptionSegment'];
export type WorkflowVersion = Schemas['WorkflowVersion'];

/** What a description or a diff is about: the saved draft or a numbered version. */
export type DescriptionTarget = { kind: 'draft' } | { kind: 'version'; number: number };

/** The target in the cache key: `draft` or `v2`. */
function targetKey(target: DescriptionTarget): string {
  return target.kind === 'draft' ? 'draft' : `v${target.number}`;
}

/** `['workflows', id, 'description', target]`: the description of a target (plan, E10-31). */
export function descriptionKey(workflowId: string, target: DescriptionTarget) {
  return [...workflowKey(workflowId), 'description', targetKey(target)] as const;
}

/** The text diff of a target, against the base (versions: `against`; the draft is always against the published one). */
export function diffKey(workflowId: string, target: DescriptionTarget, against?: number) {
  return [...workflowKey(workflowId), 'description', 'diff', targetKey(target), against ?? 'base'] as const;
}

/** The versions of the workflow, for the target selector. */
export function descriptionVersionsKey(workflowId: string) {
  return [...workflowKey(workflowId), 'description', 'versions'] as const;
}

/** The generated description of the draft (`GET …/draft/description`) or of a version (`GET …/versions/{n}/description`). */
export function useDescription(workflowId: string, target: DescriptionTarget) {
  const client = useApiClient();
  return useQuery({
    queryKey: descriptionKey(workflowId, target),
    queryFn: ({ signal }) =>
      dataOrError(
        target.kind === 'draft'
          ? client.GET('/v1/workflows/{id}/draft/description', { params: { path: { id: workflowId } }, signal })
          : client.GET('/v1/workflows/{id}/versions/{number}/description', {
              params: { path: { id: workflowId, number: target.number } },
              signal,
            }),
      ),
  });
}

/**
 * The text diff: of the draft against the published version (`GET …/draft/diff`), or of a version against `against` (or
 * against its base version, when `against` is missing; `GET …/versions/{n}/diff`).
 */
export function useDescriptionDiff(workflowId: string, target: DescriptionTarget, against?: number) {
  const client = useApiClient();
  return useQuery({
    queryKey: diffKey(workflowId, target, against),
    queryFn: ({ signal }) =>
      dataOrError(
        target.kind === 'draft'
          ? client.GET('/v1/workflows/{id}/draft/diff', { params: { path: { id: workflowId } }, signal })
          : client.GET('/v1/workflows/{id}/versions/{number}/diff', {
              params: { path: { id: workflowId, number: target.number }, query: against === undefined ? {} : { against } },
              signal,
            }),
      ),
  });
}

/** The first page of the workflow versions (`GET …/versions`), newest first as the API gives them; failing here only hides the other versions. */
export function useDescriptionVersions(workflowId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: descriptionVersionsKey(workflowId),
    queryFn: ({ signal }) => dataOrError(client.GET('/v1/workflows/{id}/versions', { params: { path: { id: workflowId } }, signal })),
    select: (page) => page.items,
  });
}

/** The file the browser saves: the Markdown and the name the back gave it. */
export interface MarkdownFile {
  blob: Blob;
  fileName: string;
}

/** The name used when `Content-Disposition` is missing or has no name. */
export function fallbackFileName(workflowId: string, target: DescriptionTarget): string {
  return target.kind === 'draft' ? `description-${workflowId}-draft.md` : `description-${workflowId}-v${target.number}.md`;
}

/**
 * The file name of `Content-Disposition` (`filename="…"` or `filename*=UTF-8''…`), without any folder in it. Without the
 * header or without a name: the fallback.
 */
export function markdownFileName(header: string | null, fallback: string): string {
  if (header) {
    const extended = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(header);
    let name: string | undefined;
    if (extended?.[1]) {
      try {
        name = decodeURIComponent(extended[1].trim());
      } catch {
        name = undefined;
      }
    }
    if (!name) {
      const plain = /filename\s*=\s*(?:"([^"]*)"|([^;]+))/.exec(header);
      name = (plain?.[1] ?? plain?.[2] ?? '').trim();
    }
    const base = name.split(/[\/]/).pop()?.trim() ?? '';
    if (base !== '' && base !== '.' && base !== '..') return base;
  }
  return fallback;
}

/**
 * Downloads the description in Markdown (`GET …/description/markdown`): an action of the person, not a cached query.
 * Resolves with the file and the name of `Content-Disposition`.
 */
export function useDownloadDescription(workflowId: string, target: DescriptionTarget) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    // The file is handed to the browser once; it is not kept in the mutation cache.
    gcTime: 0,
    mutationFn: async (): Promise<MarkdownFile> => {
      const call =
        target.kind === 'draft'
          ? client.GET('/v1/workflows/{id}/draft/description/markdown', { params: { path: { id: workflowId } }, parseAs: 'blob' })
          : client.GET('/v1/workflows/{id}/versions/{number}/description/markdown', {
              params: { path: { id: workflowId, number: target.number } },
              parseAs: 'blob',
            });
      const blob = await dataOrError(call);
      const { response } = await call;
      return { blob, fileName: markdownFileName(response.headers.get('Content-Disposition'), fallbackFileName(workflowId, target)) };
    },
    onMutate: () => sessionDataMark(queryClient),
  });
}
