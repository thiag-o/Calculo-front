// The automatic link of the parameters (E13-43), only when a dependency is added and when its version changes: it reads the
// result of the version and fills, by the same name, the parameters that have no value yet. When the read fails, "Tentar de
// novo" makes the link. Leaving the editor
// cancels the read (React Query cancels a request that uses its `signal` when the last reader unmounts), so nothing is written.
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useApiClient } from '../../../api';
import type { DependencyDeclaration } from '../../definition';
import { useDraftEditor } from '../../draft';
import { dependencyKey, updateDependency } from '../dependencyIdentity';
import { fetchResultInterface, resultInterfaceKey } from '../queries';
import { linksByName, targetOf } from './compatibility';

let actions = 0;

/** The merge key of one action (adding, changing the version): the link it brings is part of the same undo step. */
export function linkMergeKey(): string {
  actions += 1;
  return `dependency.link:${actions}`;
}

export type AutoLink = (dependency: DependencyDeclaration, version: number, mergeKey: string) => void;

/** The version whose automatic link could not be made, by dependency (`dependencyKey`). */
const failedLinks = new Map<number, number>();

export function useAutoLink(): AutoLink {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { change } = useDraftEditor();
  return useCallback(
    (dependency, version, mergeKey) => {
      const key = dependencyKey(dependency);
      failedLinks.delete(key);
      void queryClient
        .fetchQuery({
          queryKey: resultInterfaceKey(dependency.workflow_id, version),
          queryFn: ({ signal }) => fetchResultInterface(client, dependency.workflow_id, version, signal),
          staleTime: Infinity,
        })
        .then((result) =>
          change(
            (current) =>
              updateDependency(current, dependency, (item) => {
                if (item.version !== version) return item;
                const added = linksByName(current.parameters, result.parameters.map(targetOf), item.parameters);
                return added.length === 0 ? item : { ...item, parameters: [...item.parameters, ...added] };
              }),
            { mergeKey },
          ),
        )
        // The item of the dependency shows the error of this same read, with "Tentar de novo".
        .catch(() => {
          failedLinks.set(key, version);
        });
    },
    [change, client, queryClient],
  );
}

/** "Tentar de novo" of the result of a dependency: makes the automatic link that the failed read left undone. */
export function useRetryLink(): (dependency: DependencyDeclaration) => void {
  const autoLink = useAutoLink();
  return useCallback(
    (dependency) => {
      const { version } = dependency;
      if (version !== null && failedLinks.get(dependencyKey(dependency)) === version) autoLink(dependency, version, linkMergeKey());
    },
    [autoLink],
  );
}
