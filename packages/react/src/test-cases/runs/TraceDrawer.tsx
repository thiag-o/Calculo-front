import * as RadixDialog from '@radix-ui/react-dialog';
import { useRef, type ReactNode } from 'react';
import { Button, Text, useFluxoPortal } from '../../design-system';
import { CloseIcon } from './icons';
import type { TestResult, TestTrace } from './queries';
import './runs.css';

/** What `renderTrace` receives: the trace of the test and its result (name, origin and what was expected). */
export interface TestTraceArgs {
  trace: TestTrace;
  result: TestResult;
}

/**
 * Draws the trace of a test (E10-28). The `module/` gives it as a render prop, with the `UnitRunResult` of the editor, because
 * this vertical does not import the editor (ADR 0078).
 */
export type RenderTestTrace = (args: TestTraceArgs) => ReactNode;

export interface TraceDrawerProps {
  result: TestResult;
  trace: TestTrace;
  renderTrace: RenderTestTrace;
}

/**
 * **Ver trace** (estilos.md §13): the button and the side drawer with the trace of the test, drawn by `renderTrace`. Modal:
 * the focus stays inside; Esc and "Fechar" close it and the focus goes back to **Ver trace**. The portal sits in the module
 * root (ADR 0011).
 */
export function TraceDrawer({ result, trace, renderTrace }: TraceDrawerProps) {
  const portal = useFluxoPortal();
  const panel = useRef<HTMLDivElement>(null);
  return (
    <RadixDialog.Root>
      <RadixDialog.Trigger asChild>
        <Button size="small">Ver trace</Button>
      </RadixDialog.Trigger>
      {portal ? (
        <RadixDialog.Portal container={portal}>
          <RadixDialog.Overlay className="fc-test-run-drawer-backdrop" />
          <RadixDialog.Content
            ref={panel}
            className="fc-test-run-drawer"
            aria-describedby={undefined}
            onOpenAutoFocus={(event) => {
              // The focus goes to the drawer itself, not to "Fechar": its tooltip would open on focus and the first Esc would
              // close the tooltip, not the drawer.
              event.preventDefault();
              panel.current?.focus();
            }}
          >
            <div className="fc-test-run-drawer-header">
              <div className="fc-test-run-drawer-title">
                <RadixDialog.Title asChild>
                  <Text as="h2" variant="heading-16">
                    Trace do teste
                  </Text>
                </RadixDialog.Title>
                <Text as="p" variant="label-13" emphasis="secondary" className="fc-test-run-wrap">
                  {result.name}
                </Text>
              </div>
              <RadixDialog.Close asChild>
                <Button iconOnly variant="ghost" size="small" label="Fechar" icon={<CloseIcon />} />
              </RadixDialog.Close>
            </div>
            <div className="fc-test-run-drawer-body">{renderTrace({ trace, result })}</div>
          </RadixDialog.Content>
        </RadixDialog.Portal>
      ) : null}
    </RadixDialog.Root>
  );
}
