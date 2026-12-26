// Vertical "test-cases" (ADR 0003).
// Workflow test cases (inputs → expected outputs) and reference file.
// This file is the vertical's public interface; the rest of the folder is private.

// The Testes screen of a workflow (`/workflows/:id/tests`, E7-25 and E10-27): the Testes do workflow and the Arquivo de
// referência sections.
export { TestCases } from './TestCases';
export type { TestCasesProps } from './TestCases';
// The permissions of the screen (E7-14) and the cache keys, all under `['test-cases', …]`.
export { SIMULATIONS_RUN, TEST_CASES_EDIT, TEST_CASES_KEY, referenceFilesKey } from './reference-files';
export type { ReferenceFile } from './reference-files';
// "Simular" with a reference file (E7-25), also on a version (E10-30, the screen of a version), and the reference files to pick.
export { SimulateDialog, VERSION_NOT_FOUND_MESSAGE, useReferenceFiles } from './reference-files';
export type { SimulateDialogProps, Simulation } from './reference-files';
// Running the tests (E10-28), for the Testes tab of the editor and the screen of a version: the compact panel, the summary
// ("4 passando · 1 falhando · rodados há 1 min") and the hook of the run, with the type of the render prop of **Ver trace**.
export { TestRunPanel, RunSummary, testRunKey, useTestRun } from './runs';
export type { RenderTestTrace, TestResult, TestRun, TestRunPanelProps, TestRunTarget, TestTraceArgs } from './runs';
// **Salvar como teste** (E10-29): the action that proposes the line of a test from a real record (the "Calcular" by the key
// or a record of an execution) and the dialog that saves it.
export { NOT_OK_TEST_REASON, SaveAsTest } from './save-as-test';
export type { SaveAsTestProps, TestCaseProposalSource } from './save-as-test';
