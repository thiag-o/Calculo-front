// Sub-vertical "placement" of the "editor" vertical (ADR 0003): where a new block goes on the canvas. The canvas
// ("Cálculo", "Fonte"…) and "Inserir componente" share this one rule. A leaf: it imports neither `canvas` nor
// `component-instance`.
export { barPositions, freePosition, nodeSize, rememberSize } from './placement';
export type { Position } from './placement';
