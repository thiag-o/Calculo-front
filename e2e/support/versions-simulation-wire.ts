// Epic 12 simulated API: the definition of a workflow function as the real backend writes it on the wire. A function leaves out what
// is optional with a default in the contract: `parameters` when empty, `root.batch_source` when null, and the settings added by the
// versions 3 and 4 while they hold the default. The simulation keeps the complete definition and answers with this one, so the
// screens meet the same missing fields they meet with the real backend (ensaio do épico 12, item 1).
import type { Definition } from './versions-simulation-model';

const DEFAULT_ERROR_LIMIT_PERCENT = '5';
const DEFAULT_TRACE_LEVEL = 'standard';
const DEFAULT_PRE_VALIDATION_ALERT_PERCENT = '1';

/** The definition as the backend answers it: a function without the optional fields at their defaults; any other kind, untouched. */
export function onTheWire(definition: Definition): Definition {
  if (definition.kind !== 'function') return definition;
  const { parameters, root, settings, ...rest } = definition;
  const { batch_source: batchSource, ...restOfRoot } = root;
  const { error_limit_percent: errorLimit, trace_level: traceLevel, pre_validation_alert_percent: alertPercent, ...restOfSettings } = settings;
  return {
    ...rest,
    settings: {
      ...restOfSettings,
      ...(errorLimit === undefined || errorLimit === DEFAULT_ERROR_LIMIT_PERCENT ? {} : { error_limit_percent: errorLimit }),
      ...(traceLevel === undefined || traceLevel === DEFAULT_TRACE_LEVEL ? {} : { trace_level: traceLevel }),
      ...(alertPercent === undefined || alertPercent === DEFAULT_PRE_VALIDATION_ALERT_PERCENT ? {} : { pre_validation_alert_percent: alertPercent }),
    },
    ...(parameters === undefined || parameters.length === 0 ? {} : { parameters }),
    root: { ...restOfRoot, ...(batchSource ? { batch_source: batchSource } : {}) },
  };
}
