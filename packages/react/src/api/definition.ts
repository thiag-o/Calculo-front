import type { components } from './generated/schema';

type Schemas = components['schemas'];
type Settings = Schemas['WorkflowSettings'];
type Root = Schemas['WorkflowRoot'];

/** The definition as the API answers it: what is optional with a default in the contract may be missing (a new function has none of it). */
export type AnsweredDefinition = Schemas['WorkflowDefinition'];

/** The settings with the ones the versions 3 and 4 added, always there. */
export type CompleteSettings = Settings & Required<Pick<Settings, 'error_limit_percent' | 'trace_level' | 'pre_validation_alert_percent'>>;
/** The root with the batch source always there (`null` in a function and in a workflow that has none). */
export type CompleteRoot = Root & Required<Pick<Root, 'batch_source'>>;

/**
 * The definition with what the contract leaves optional filled in: `parameters` and `dependencies` (empty), `root.batch_source`
 * (`null`) and the three settings of the versions 3 and 4 (their defaults). The screens receive this one, so none reads a missing
 * field. The `dependency` of a source stays as it came: missing and `null` are read the same way (E13-1, D343).
 */
export type CompleteDefinition = Omit<AnsweredDefinition, 'parameters' | 'dependencies' | 'settings' | 'root'> & {
  parameters: NonNullable<AnsweredDefinition['parameters']>;
  dependencies: NonNullable<AnsweredDefinition['dependencies']>;
  settings: CompleteSettings;
  root: CompleteRoot;
};

/** The defaults of the contract for the settings added by the versions 3 and 4. */
export const DEFAULT_ERROR_LIMIT_PERCENT = '5';
export const DEFAULT_TRACE_LEVEL = 'standard';
export const DEFAULT_PRE_VALIDATION_ALERT_PERCENT = '1';

function isCompleteSettings(settings: Settings): settings is CompleteSettings {
  return settings.error_limit_percent !== undefined && settings.trace_level !== undefined && settings.pre_validation_alert_percent !== undefined;
}

function isCompleteRoot(root: Root): root is CompleteRoot {
  return root.batch_source !== undefined;
}

/** Whether the definition has all of it already (then `completeDefinition` gives back the very same object). */
function isCompleteDefinition(definition: AnsweredDefinition): definition is CompleteDefinition {
  return definition.parameters !== undefined && definition.dependencies !== undefined && isCompleteSettings(definition.settings) && isCompleteRoot(definition.root);
}

/**
 * Completes a definition where it is read, in one place: the backend leaves out `parameters`, `dependencies`, `root.batch_source` and the settings
 * at their defaults when a function is new or came from Componentizar (and a draft of an older version lacks the settings).
 * What is there stays as it is, `schema_version` included (only writing sets it), and what is already set stays the same object
 * (ADR 0044). Reading never makes the draft changed: the content of a complete definition does not change.
 */
export function completeDefinition(definition: AnsweredDefinition): CompleteDefinition {
  if (isCompleteDefinition(definition)) return definition;
  const { settings, root } = definition;
  return {
    ...definition,
    parameters: definition.parameters ?? [],
    dependencies: definition.dependencies ?? [],
    settings: isCompleteSettings(settings)
      ? settings
      : {
          ...settings,
          error_limit_percent: settings.error_limit_percent ?? DEFAULT_ERROR_LIMIT_PERCENT,
          trace_level: settings.trace_level ?? DEFAULT_TRACE_LEVEL,
          pre_validation_alert_percent: settings.pre_validation_alert_percent ?? DEFAULT_PRE_VALIDATION_ALERT_PERCENT,
        },
    root: isCompleteRoot(root) ? root : { ...root, batch_source: null },
  };
}

/** The only version of the schema the editor writes: it reads 1 to 8, and the API refuses an older one that has what a newer one added. */
export const DEFINITION_SCHEMA_VERSION = 8;

/**
 * The definition as it is written, and as it is sent to the analysis: the same completion the read does, in the current version
 * (the backend refuses a version 1 to 3 that has fields of a later one). What is already set stays the same object (ADR 0044).
 */
export function toWrittenDefinition(definition: AnsweredDefinition): CompleteDefinition {
  return { ...completeDefinition(definition), schema_version: DEFINITION_SCHEMA_VERSION };
}
