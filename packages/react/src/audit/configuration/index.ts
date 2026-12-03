// Sub-vertical "configuration" of the "audit" vertical (ADR 0003): Audit › Configuration (the tenant configuration
// log). This folder's interface; other verticals reach it only through audit/index.ts.
export { ConfigurationEvents } from './ConfigurationEvents';
export type { ConfigurationEventsProps, EntityFilter } from './ConfigurationEvents';
