// Sub-vertical "detail" of "states" (ADR 0081): the screen of one state (`/states/:id`), with the boxes Valor atual and
// Valor inicial, the values per key and the statement (from `statement/`). F163 and F164 wire "Ajustar valor" and "Simular
// cascata" here.
export { StateDetail } from './StateDetail';
export type { StateDetailProps } from './StateDetail';
// The address that opens the screen on a cascade simulation (`/states/:id?cascade=<id>`, E11-24).
export { CASCADE_PARAM, KEY_PARAM, readStateAddress, stateSearch } from './address';
export type { StateAddress } from './address';
