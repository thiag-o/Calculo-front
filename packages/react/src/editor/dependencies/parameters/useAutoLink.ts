// The automatic link of the parameters (E13-43), only when a dependency is added and when its version changes: it reads the
// result of the version and fills, by the same name, the parameters that have no value yet.
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useApiClient } from '../../../api';
import type { DependencyDeclaration } from '../../definition';
import { useDraftEditor } from '../../draft';
import { updateDependency } from '../dependencyIdentity';
import { fetchResultInterface, resultInterfaceKey } from '../queries';
import { linksByName, targetOf } from './compatibility';

let actions = 0;

/** The merge key of one action (adding, changing the version): the link it brings is part of the same undo step. */
export function linkMergeKey(): string {
  actions += 1;
  return `dependency.link:${actions}`;
}

export type AutoLink = (dependency: DependencyDeclaration, version: number, mergeKey: string) => void;

export function useAutoLink(): AutoLink {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { change } = useDraftEditor();
  return useCallback(
    (dependency, version, mergeKey) => {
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
        .catch(() => undefined);
    },
    [change, client, queryClient],
  );
}
