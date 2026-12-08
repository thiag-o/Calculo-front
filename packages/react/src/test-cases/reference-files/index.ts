// Sub-vertical "reference-files" of "test-cases" (E7-25): the reference files of a workflow (upload with progress, errors by
// line, list, remove) and "Simular", which compares the saved draft with a file. Used by the Testes screen of the vertical.
export { ReferenceFiles } from './ReferenceFiles';
export type { ReferenceFilesProps } from './ReferenceFiles';
export { SIMULATIONS_RUN, TEST_CASES_EDIT, TEST_CASES_KEY, referenceFilesKey } from './queries';
export type { ReferenceFile } from './queries';
// "Simular" with a reference file, on the saved draft or on a version (the screen of a version, E10-30), and the files to pick.
export { SimulateDialog } from './SimulateDialog';
export type { SimulateDialogProps } from './SimulateDialog';
export { useReferenceFiles } from './queries';
// The message of a version the workflow does not have: one text for the version screens of both verticals.
export { VERSION_NOT_FOUND_MESSAGE } from './messages';
export type { Simulation } from './queries';
