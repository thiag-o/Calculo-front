// Sub-vertical "runs" of "test-cases" (E10-28): running the tests on the draft or on a version, the summary ("4 passando · 1
// falhando · rodados há 1 min"), the grid of expected against obtained of each test and **Ver trace**. Used by the Testes
// screen, by the Testes tab of the editor and by the screen of a version.
export { TestRunPanel } from './TestRunPanel';
export type { TestRunPanelProps } from './TestRunPanel';
export { TestRunControls } from './TestRunControls';
export type { TestRunControlsProps, TestRunner } from './TestRunControls';
export { RunSummary } from './RunSummary';
export type { RunSummaryProps } from './RunSummary';
export { TestResultDetails, TestResultMark } from './TestResultDetails';
export type { TestResultDetailsProps } from './TestResultDetails';
export type { RenderTestTrace, TestTraceArgs } from './TraceDrawer';
export { useTestRun, testRunKey, versionTestResultsKey } from './queries';
export type { TestResult, TestRun, TestOutcome, TestRunTarget, TestTrace } from './queries';
