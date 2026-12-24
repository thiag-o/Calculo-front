// Leaf sub-vertical "literals" of the "editor" vertical (ADR 0114): the literals of the formula language from what a
// person types and back, used by "sources" and "dependencies". It imports neither of them.
export { isParameter, toLiteral, fromLiteral, fitsDatePicker } from './literals';
export type { LiteralReading } from './literals';
