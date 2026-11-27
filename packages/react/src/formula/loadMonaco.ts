// Monaco loader (ADR 0037, E4-21): the only place that reaches `monaco-editor`, always through `import()`, so the package
// entry never contains it and the browser downloads the `monaco` chunk only when a formula field mounts.
// The editor core (`editor/editor.api`) plus only the contributions the formula field uses (monacoContributions.ts, ADR 0080):
// no TypeScript, JSON or CSS language services; the `fluxo-formula` language is ours.
import type * as MonacoApi from 'monaco-editor/editor/editor.api';

export type Monaco = typeof MonacoApi;

interface MonacoEnvironmentHolder {
  MonacoEnvironment?: { getWorker?: (workerId: string, label: string) => Worker; [key: string]: unknown };
}

let loading: Promise<Monaco> | null = null;

/**
 * Loads Monaco once per page, with the contributions of the formula field (autocomplete, snippets, quick fix and hover)
 * registered before any editor is created, and the codicon font of their icons (ADR 0080). The editor worker is the local file emitted by the build (no CDN). A host that
 * already set its own `MonacoEnvironment` (it uses Monaco too) keeps it. A failed load is not cached: the next field that
 * mounts tries again.
 */
export function loadMonaco(): Promise<Monaco> {
  loading ??= Promise.all([
    import('monaco-editor/editor/editor.api'),
    import('monaco-editor/editor/editor.worker?worker'),
    import('./monacoContributions'),
  ]).then(
    ([monaco, worker, contributions]) => {
      contributions.installCodiconFont();
      const holder = globalThis as MonacoEnvironmentHolder;
      const EditorWorker = worker.default;
      holder.MonacoEnvironment ??= { getWorker: () => new EditorWorker() };
      return monaco;
    },
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}
