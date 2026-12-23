import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError, completeDefinition } from '../../api';
import { pushHistory, redoHistory, startHistory, undoHistory, type History } from './history';
import {
  fetchDraftAgain,
  saveDraft,
  trackDraftSave,
  useDraftAnalysis,
  useDraftClients,
  type AnalysisTarget,
  type CompleteDefinition,
  type Dependency,
  type Draft,
  type GroupInterface,
  type ComponentUsage,
  type DependencyUsage,
  type DraftSymbol,
  type WorkflowDefinition,
  type WorkflowProblem,
} from './queries';
import { WORKFLOW_ITEM, type EditorItem, type EditorSelection } from './selection';
import { ComponentizedToast } from './ComponentizedToast';
import { dropUnsavedChange, keepUnsavedChange, type UnsavedDraftChange } from './unsavedChanges';

/** The draft is saved by itself this long after the last change (E4-23). */
export const SAVE_DELAY_MS = 2000;
/** The analysis runs this long after the last change (E4-23). */
export const ANALYSIS_DELAY_MS = 400;

/**
 * Where the saving stands:
 * - `saved`: nothing to save; `savedAt` is the moment of the last save;
 * - `pending`: changes waiting for the 2 s pause;
 * - `saving`: a `PUT` in progress;
 * - `error`: the last save failed (`error`); the next change, or "Tentar de novo", tries again;
 * - `conflict`: `409 draft_conflict`; nothing is saved until "Recarregar rascunho".
 */
export type SaveStatus = 'saved' | 'pending' | 'saving' | 'error' | 'conflict';

export interface SaveState {
  status: SaveStatus;
  /** When the draft was last saved (ISO), by anyone. */
  savedAt: string;
  error: unknown;
}

/** The reload after a conflict ("Recarregar rascunho"). */
export interface ReloadState {
  reloading: boolean;
  error: unknown;
}

export interface ChangeOptions {
  /**
   * Changes with the same key, less than 1 s apart, become one undo step (the same field being typed, e.g.
   * `root.nodes[2].expression`). Without it, each change is a step.
   */
  mergeKey?: string;
}

/** A new definition, or a function that makes it from the current one (the editor completes what it gets: `completeDefinition`). */
export type DefinitionUpdate = WorkflowDefinition | ((current: CompleteDefinition) => WorkflowDefinition);

/**
 * What the componentization of a group left behind (E12-27): the notices read it. The node keeps the id of the group it
 * replaced, so the selection stays on it.
 */
export interface ComponentizedGroup {
  /** The id of the node: the group's, and now the component's. */
  nodeId: string;
  /** The function workflow that was created. */
  workflowId: string;
  /** Its name. */
  name: string;
  /** How many tests of the workflow changed the names of their inputs (`test_cases_renamed`). */
  testCasesRenamed: number;
  /** A qualified name those tests now use ("grp_pontuacao.fator"), for the toast; `null` when the group reads nothing from outside. */
  example: string | null;
}

/** The local editing state of the draft, shared by the editor's panels (`useDraftEditor`). */
export interface DraftEditorValue {
  workflowId: string;
  /** The definition being edited (the local copy, ahead of the server while not saved), complete: `parameters` and the rest are always there. */
  definition: CompleteDefinition;
  /** The draft revision the next save goes over. */
  revision: number;
  /** The problems and the symbols of the latest analysis or save. */
  problems: readonly WorkflowProblem[];
  symbols: readonly DraftSymbol[];
  /**
   * What each node reads (`reads`), from the same analysis or save as `problems`: the canvas ports and links and the
   * Delete count come from here. Like the problems, they refer to `analyzedDefinition`: a node added after it (not
   * analyzed yet) has no entry until the next analysis (`problemsOutdated` says one is on the way).
   */
  dependencies: readonly Dependency[];
  /** The node ids in run order (topological), from the same analysis or save; empty with a cycle. */
  order: readonly string[];
  /**
   * The derived Input, the Output and the inner order of each group (`groups` of the same analysis or save): the canvas
   * draws the group's Input bar from here, never from the formulas. A group added after the analysis has no entry yet.
   */
  groups: readonly GroupInterface[];
  /**
   * The component instances of the analysis (`components` of the same analysis or save), by `node_id`: the function, the pinned
   * `version`, the `latest_version` and `newer_available`. The badge and the dot of a new version read it, never the list of
   * versions. An instance added after the analysis has no entry yet.
   */
  components: readonly ComponentUsage[];
  /**
   * The workflows whose result the definition uses (`workflow_dependencies` of the same analysis or save, E13-1, D335), by `alias`: the
   * name, the pinned `version`, the `latest_version` and `newer_available`. Not the `dependencies` above (what each node reads). Like
   * the problems, they refer to `analyzedDefinition`: one declared after it has no entry yet.
   */
  workflowDependencies: readonly DependencyUsage[];
  /**
   * The definition those problems were found in. Their `path` (`root.nodes[1]…`) and positions refer to it, not to
   * `definition`, while the analysis of the latest change has not come back.
   */
  analyzedDefinition: CompleteDefinition;
  /** The definition changed after the problems were found (the analysis of the latest change is on the way). */
  problemsOutdated: boolean;
  /** The analysis of the latest change failed: the problems shown are older. The next change tries again. */
  analysisFailed: boolean;
  /** Without `workflows.edit` (E4-20): `change`, `undo` and `redo` do nothing and nothing is saved. */
  readOnly: boolean;
  selection: EditorSelection;
  /** Selects an item and, optionally, the field to bring into view (the `path` of a problem). */
  select: (item: EditorItem, field?: string | null) => void;
  /** Changes the definition: one undo step, the analysis after 400 ms and the save after 2 s. */
  change: (update: DefinitionUpdate, options?: ChangeOptions) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  save: SaveState;
  /** Tries the failed save again, right away. */
  retrySave: () => void;
  /**
   * Saves what is pending right away (before "Calcular", E4-23) and resolves with the saved revision, or `null` when it
   * could not save (read-only, conflict or error, shown in `save`).
   */
  flush: () => Promise<number | null>;
  /** "Recarregar rascunho": takes the server's draft and drops the local changes (nothing is merged, E4-23). */
  reload: () => Promise<void>;
  reloadState: ReloadState;
  /** The latest group turned into a component from this editor (until the notices are dismissed), or `null`. */
  componentized: ComponentizedGroup | null;
  /**
   * After the `POST` that componentized a group: takes the draft in its new revision (the group is now the component, of
   * the same id, and the selection stays on it) and keeps `info` for the notices. Resolves `false` when the draft could
   * not be read again (`reloadState` says why); the local draft is then the old one.
   */
  adoptComponentization: (info: ComponentizedGroup) => Promise<boolean>;
  dismissComponentized: () => void;
}

const DraftEditorContext = createContext<DraftEditorValue | null>(null);

/** The draft being edited. Only inside `DraftEditorProvider` (the editor screen mounts it). */
export function useDraftEditor(): DraftEditorValue {
  const value = useContext(DraftEditorContext);
  if (!value) throw new Error('useDraftEditor precisa do DraftEditorProvider (a tela do editor o monta).');
  return value;
}

/** The mutable state of the saving, read by the timers and by the save on close (outside the render). */
interface Live {
  /** Local version: grows on each change, undo, redo and reload. */
  version: number;
  /** The local version the server has. */
  savedVersion: number;
  revision: number;
  saving: Promise<void> | null;
  /** A save was asked while another was running. */
  again: boolean;
  failed: boolean;
  conflict: boolean;
  readOnly: boolean;
  /** Why the last save failed (kept with the change when the editor closes in conflict). */
  lastError: unknown;
  /** The editor closed: a save that fails from now on keeps the change in memory (`keepUnsavedChange`). */
  closed: boolean;
}

interface AnalysisResult {
  version: number;
  definition: CompleteDefinition;
  problems: readonly WorkflowProblem[];
  symbols: readonly DraftSymbol[];
  dependencies: readonly Dependency[];
  order: readonly string[];
  groups: readonly GroupInterface[];
  components: readonly ComponentUsage[];
  workflowDependencies: readonly DependencyUsage[];
}

function itemExists(definition: CompleteDefinition, item: EditorItem): boolean {
  if (item.type !== 'node') return true;
  // At any depth: a node inside a group (inside another group) is still there.
  const present = (nodes: CompleteDefinition['root']['nodes']): boolean =>
    nodes.some((node) => node.id === item.id || (node.type === 'group' && present(node.nodes)));
  return present(definition.root.nodes);
}

export interface DraftEditorProviderProps {
  /** The draft as the server sent it (`GET …/draft`). Read once: later changes come from the editor itself. */
  draft: Draft;
  readOnly: boolean;
  /**
   * Only with `readOnly`, the canvas of a frozen definition (the "Depurar" screen): the analysis (`problems`, `symbols`,
   * `dependencies`, `order` and `groups` of `draft`) may come after the first render, and the provider takes it when it comes,
   * without being mounted again. Without it (the editor), `draft` is read once.
   */
  followAnalysis?: boolean;
  /**
   * Who is editing (`draftOwner`: user and tenant). If the save on close fails, the change is kept in memory under this
   * owner, for the next screen to offer "Voltar ao editor".
   */
  owner?: string;
  /**
   * A change the previous editor of this workflow could not save on close (`findUnsavedChange`). The editor starts from
   * it (one undo step over the server's draft) and saves it again right away, over the revision it was made on.
   */
  unsaved?: UnsavedDraftChange | null;
  children?: ReactNode;
}

/**
 * Keeps the local edit of a draft (E4-20, E4-23): the definition with "desfazer" of up to 50 steps, the selected item,
 * the analysis 400 ms after the last change (problems and symbols, nothing saved), the save 2 s after the last change and
 * when the editor closes, and the `409 draft_conflict`, which stops the saving until "Recarregar rascunho".
 */
export function DraftEditorProvider({ draft, readOnly, followAnalysis = false, owner = '', unsaved = null, children }: DraftEditorProviderProps) {
  const { client, queryClient } = useDraftClients();
  const workflowId = draft.workflow_id;
  // The change left unsaved by the previous editor, taken once (read-only cannot save it: it stays for later).
  const [restored] = useState(() => (unsaved && !readOnly && unsaved.workflowId === workflowId ? unsaved : null));
  const restoredVersion = restored ? 1 : 0;

  // The draft is completed where the editor takes it (a function new or from Componentizar comes without `parameters`): the
  // completion is not a change, so nothing is pending and nothing is saved because of it.
  const [startDefinition] = useState(() => completeDefinition(draft.definition));
  const [restoredDefinition] = useState(() => (restored ? completeDefinition(restored.definition) : null));
  const [history, setHistoryState] = useState<History<CompleteDefinition>>(() =>
    restoredDefinition ? pushHistory(startHistory(startDefinition), restoredDefinition, Date.now()) : startHistory(startDefinition),
  );
  const historyRef = useRef(history);
  const [selection, setSelection] = useState<EditorSelection>({ item: WORKFLOW_ITEM, field: null });
  const [result, setResult] = useState<AnalysisResult>(() => ({
    version: 0,
    definition: startDefinition,
    problems: draft.problems,
    symbols: draft.symbols,
    dependencies: draft.dependencies,
    order: draft.order,
    groups: draft.groups,
    components: draft.components,
    workflowDependencies: draft.workflow_dependencies,
  }));
  /** The local version on screen (the `live.version` of the last render). */
  const [version, setVersion] = useState(restoredVersion);
  const [save, setSave] = useState<SaveState>({ status: restored ? 'pending' : 'saved', savedAt: draft.updated_at, error: null });
  const [reloadState, setReloadState] = useState<ReloadState>({ reloading: false, error: null });
  const [analysisTarget, setAnalysisTarget] = useState<AnalysisTarget | null>(() =>
    restoredDefinition ? { version: restoredVersion, definition: restoredDefinition } : null,
  );
  const [revision, setRevision] = useState(restored ? restored.revision : draft.revision);

  const live = useRef<Live>({
    version: restoredVersion,
    savedVersion: 0,
    revision: restored ? restored.revision : draft.revision,
    saving: null,
    again: false,
    failed: false,
    conflict: false,
    readOnly,
    lastError: null,
    closed: false,
  });
  live.current.readOnly = readOnly;
  const ownerRef = useRef(owner);
  ownerRef.current = owner;
  // The restored change stays in memory until a save of it works (or "Recarregar rascunho" drops it on purpose): leaving
  // before that, or a save that fails, must not lose it.
  const restoredRef = useRef(restored);

  /** Keeps the change on screen in memory, for the next screen and the reopened editor (the editor is gone). */
  const keepOnScreenChange = useCallback(
    (error: unknown) => {
      keepUnsavedChange(queryClient, {
        workflowId,
        owner: ownerRef.current,
        definition: historyRef.current.present,
        revision: live.current.revision,
        error,
      });
    },
    [queryClient, workflowId],
  );
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const analysisTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applyResult = useCallback((next: AnalysisResult) => {
    setResult((current) => (next.version >= current.version ? next : current));
  }, []);

  const { problems: draftProblems, symbols: draftSymbols, dependencies: draftDependencies, order: draftOrder, groups: draftGroups, components: draftComponents, workflow_dependencies: draftWorkflowDependencies } = draft;
  useEffect(() => {
    if (!followAnalysis || !live.current.readOnly) return;
    setResult((current) =>
      current.problems === draftProblems &&
      current.symbols === draftSymbols &&
      current.dependencies === draftDependencies &&
      current.order === draftOrder &&
      current.groups === draftGroups &&
      current.components === draftComponents &&
      current.workflowDependencies === draftWorkflowDependencies
        ? current
        : { ...current, problems: draftProblems, symbols: draftSymbols, dependencies: draftDependencies, order: draftOrder, groups: draftGroups, components: draftComponents, workflowDependencies: draftWorkflowDependencies },
    );
  }, [followAnalysis, draftProblems, draftSymbols, draftDependencies, draftOrder, draftGroups, draftComponents, draftWorkflowDependencies]);

  const clearTimers = useCallback(() => {
    if (saveTimer.current !== null) clearTimeout(saveTimer.current);
    if (analysisTimer.current !== null) clearTimeout(analysisTimer.current);
    saveTimer.current = null;
    analysisTimer.current = null;
  }, []);

  // One save at a time, always over the latest revision. A save asked during another runs right after it.
  const runSave = useCallback((): Promise<void> => {
    const state = live.current;
    if (state.readOnly || state.conflict) return Promise.resolve();
    if (state.saving) {
      state.again = true;
      return state.saving;
    }
    if (state.version === state.savedVersion) return Promise.resolve();
    if (saveTimer.current !== null) clearTimeout(saveTimer.current);
    saveTimer.current = null;

    const version = state.version;
    const definition = historyRef.current.present;
    state.failed = false;
    setSave((current) => ({ ...current, status: 'saving', error: null }));
    const saving = (async () => {
      try {
        const saved = await saveDraft(queryClient, client, workflowId, { revision: state.revision, definition });
        state.revision = saved.revision;
        state.savedVersion = version;
        // The change brought back from memory is on the server now (every version here starts from it).
        if (restoredRef.current) {
          dropUnsavedChange(queryClient, restoredRef.current);
          restoredRef.current = null;
        }
        setRevision(saved.revision);
        applyResult({
          version,
          definition,
          problems: saved.problems,
          symbols: saved.symbols,
          dependencies: saved.dependencies,
          order: saved.order,
          groups: saved.groups,
          components: saved.components,
          workflowDependencies: saved.workflow_dependencies,
        });
        // "Salvo há…" counts from this browser's clock: a server clock a little ahead would show "há 2 min" right away.
        setSave({ status: state.version === version ? 'saved' : 'pending', savedAt: new Date().toISOString(), error: null });
      } catch (error) {
        state.failed = true;
        state.again = false;
        state.lastError = error;
        // The editor is gone: nobody sees the note. The change stays in memory for the next screen and the reopened
        // editor, before this save settles (the reopened editor reads the draft only after it, and finds the change).
        if (state.closed) keepOnScreenChange(error);
        if (error instanceof ApiError && error.code === 'draft_conflict') {
          state.conflict = true;
          setSave((current) => ({ ...current, status: 'conflict', error }));
        } else {
          setSave((current) => ({ ...current, status: 'error', error }));
        }
      } finally {
        state.saving = null;
      }
      if (state.again) {
        state.again = false;
        await runSaveRef.current();
      }
    })();
    state.saving = saving;
    // Reading the draft again (the editor reopened, "Recarregar rascunho") waits for this save.
    trackDraftSave(queryClient, workflowId, saving);
    return saving;
  }, [applyResult, client, keepOnScreenChange, queryClient, workflowId]);
  const runSaveRef = useRef(runSave);
  runSaveRef.current = runSave;

  const commit = useCallback(
    (next: History<CompleteDefinition>) => {
      if (next === historyRef.current) return;
      historyRef.current = next;
      setHistoryState(next);
      const state = live.current;
      state.version += 1;
      const version = state.version;
      setVersion(version);
      setSelection((current) => (itemExists(next.present, current.item) ? current : { item: WORKFLOW_ITEM, field: null }));

      if (analysisTimer.current !== null) clearTimeout(analysisTimer.current);
      analysisTimer.current = setTimeout(() => {
        analysisTimer.current = null;
        setAnalysisTarget({ version, definition: next.present });
      }, ANALYSIS_DELAY_MS);

      if (state.conflict) return;
      if (saveTimer.current !== null) clearTimeout(saveTimer.current);
      setSave((current) => (current.status === 'saved' ? { ...current, status: 'pending' } : current));
      saveTimer.current = setTimeout(() => {
        saveTimer.current = null;
        void runSaveRef.current();
      }, SAVE_DELAY_MS);
    },
    [],
  );

  const change = useCallback(
    (update: DefinitionUpdate, options: ChangeOptions = {}) => {
      if (live.current.readOnly) return;
      const current = historyRef.current;
      const definition = completeDefinition(typeof update === 'function' ? update(current.present) : update);
      commit(pushHistory(current, definition, Date.now(), options.mergeKey ?? null));
    },
    [commit],
  );

  const undo = useCallback(() => {
    if (!live.current.readOnly) commit(undoHistory(historyRef.current));
  }, [commit]);
  const redo = useCallback(() => {
    if (!live.current.readOnly) commit(redoHistory(historyRef.current));
  }, [commit]);

  const select = useCallback((item: EditorItem, field: string | null = null) => setSelection({ item, field }), []);

  const retrySave = useCallback(() => {
    void runSaveRef.current();
  }, []);

  const flush = useCallback(async (): Promise<number | null> => {
    const state = live.current;
    for (;;) {
      if (state.saving) {
        await state.saving;
        if (state.failed) return null;
        continue;
      }
      if (state.readOnly || state.conflict) return null;
      if (state.version === state.savedVersion) return state.revision;
      await runSaveRef.current();
      if (state.failed) return null;
    }
  }, []);

  const loadFresh = useCallback(async (): Promise<boolean> => {
    setReloadState({ reloading: true, error: null });
    try {
      const fresh = await fetchDraftAgain(queryClient, client, workflowId);
      clearTimers();
      const state = live.current;
      // The results asked before the reload (lower version) are ignored when they arrive.
      state.version += 1;
      state.savedVersion = state.version;
      state.revision = fresh.revision;
      state.conflict = false;
      state.failed = false;
      state.again = false;
      state.lastError = null;
      // The local changes are dropped on purpose ("O que você mudou aqui… não é mantido"), the restored one too.
      if (restoredRef.current) {
        dropUnsavedChange(queryClient, restoredRef.current);
        restoredRef.current = null;
      }
      const next = startHistory(fresh.definition);
      historyRef.current = next;
      setHistoryState(next);
      setRevision(fresh.revision);
      setAnalysisTarget(null);
      setVersion(state.version);
      setResult({
        version: state.version,
        definition: fresh.definition,
        problems: fresh.problems,
        symbols: fresh.symbols,
        dependencies: fresh.dependencies,
        order: fresh.order,
        groups: fresh.groups,
        components: fresh.components,
        workflowDependencies: fresh.workflow_dependencies,
      });
      setSave({ status: 'saved', savedAt: fresh.updated_at, error: null });
      setSelection((current) => (itemExists(fresh.definition, current.item) ? current : { item: WORKFLOW_ITEM, field: null }));
      setReloadState({ reloading: false, error: null });
      return true;
    } catch (error) {
      setReloadState({ reloading: false, error });
      return false;
    }
  }, [clearTimers, client, queryClient, workflowId]);

  const reload = useCallback(async () => {
    await loadFresh();
  }, [loadFresh]);

  const [componentized, setComponentized] = useState<ComponentizedGroup | null>(null);
  const adoptComponentization = useCallback(
    async (info: ComponentizedGroup): Promise<boolean> => {
      const loaded = await loadFresh();
      setComponentized(info);
      return loaded;
    },
    [loadFresh],
  );
  const dismissComponentized = useCallback(() => setComponentized(null), []);

  // The analysis of the latest version; an older answer never replaces a newer result.
  const analysis = useDraftAnalysis(workflowId, analysisTarget);
  useEffect(() => {
    if (analysis.data && analysisTarget) {
      applyResult({
        version: analysisTarget.version,
        definition: analysisTarget.definition,
        problems: analysis.data.problems,
        symbols: analysis.data.symbols,
        dependencies: analysis.data.dependencies,
        order: analysis.data.order,
        groups: analysis.data.groups,
        components: analysis.data.components,
        workflowDependencies: analysis.data.workflow_dependencies,
      });
    }
  }, [analysis.data, analysisTarget, applyResult]);

  // Only about the version on screen: once the definition changed again, the failure is of a version already replaced.
  const analysisFailed =
    analysis.isError && analysisTarget !== null && analysisTarget.version === version && result.version < analysisTarget.version;

  // The change the previous editor could not save is back on screen and is saved again now. It leaves the memory only
  // when that save works (see `runSave`).
  useEffect(() => {
    if (restored) void runSaveRef.current();
  }, [restored]);

  // Leaving the editor saves what is pending (E4-23). The save goes on after the screen is gone; if it fails, the change
  // is kept in memory (see `runSave`), and so is a save already running that fails after the editor closed. In conflict
  // nothing can be saved: the change is kept right away, with the conflict, for "Voltar ao editor" to show it again.
  useEffect(() => {
    const state = live.current;
    state.closed = false;
    return () => {
      clearTimers();
      state.closed = true;
      if (state.readOnly || state.version === state.savedVersion) return;
      if (state.conflict) keepOnScreenChange(state.lastError);
      else void runSaveRef.current();
    };
  }, [clearTimers, keepOnScreenChange]);

  const value = useMemo<DraftEditorValue>(
    () => ({
      workflowId,
      definition: history.present,
      revision,
      problems: result.problems,
      symbols: result.symbols,
      dependencies: result.dependencies,
      order: result.order,
      groups: result.groups,
      components: result.components,
      workflowDependencies: result.workflowDependencies,
      analyzedDefinition: result.definition,
      problemsOutdated: result.version !== version,
      analysisFailed,
      readOnly,
      selection,
      select,
      change,
      undo,
      redo,
      canUndo: !readOnly && history.past.length > 0,
      canRedo: !readOnly && history.future.length > 0,
      save,
      retrySave,
      flush,
      reload,
      reloadState,
      componentized,
      adoptComponentization,
      dismissComponentized,
    }),
    [
      workflowId,
      history,
      revision,
      result,
      version,
      analysisFailed,
      readOnly,
      selection,
      select,
      change,
      undo,
      redo,
      save,
      retrySave,
      flush,
      reload,
      reloadState,
      componentized,
      adoptComponentization,
      dismissComponentized,
    ],
  );

  return (
    <DraftEditorContext.Provider value={value}>
      {children}
      {componentized && componentized.testCasesRenamed > 0 ? <ComponentizedToast info={componentized} onDismiss={dismissComponentized} /> : null}
    </DraftEditorContext.Provider>
  );
}
