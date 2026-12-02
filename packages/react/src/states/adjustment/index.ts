// Sub-vertical "adjustment" of "states" (ADR 0081): the modal "Ajustar valor" with the reason (E9-28) and the call that sends
// it. `detail` opens it from the global value and from each key; `cascade` (F164) opens it already filled in from a simulation.
export { AdjustValueDialog } from './AdjustValueDialog';
export type { AdjustTarget, AdjustValueDialogProps } from './AdjustValueDialog';
export { useAdjustState } from './queries';
export type { AdjustmentBody, AdjustmentLine } from './queries';
// How a value of the state is typed and read (the "Valor antes desta execução" of the cascade, F164, reads like "Novo valor").
export { initialValueText, readNewValue } from './newValue';
export type { NewValueReading } from './newValue';
