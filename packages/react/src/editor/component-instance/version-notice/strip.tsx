// The strip of a newer version and the note that takes its place after the update (E12-28). The component instances and the
// dependencies of a workflow (E13-45) draw both from here, each with its own texts and actions.
import { useEffect, useRef, type ReactNode } from 'react';
import { Text } from '../../../design-system';
import { updatedText } from './messages';
import './version-notice.css';

export interface NewerVersionStripProps {
  /** The accessible name of the region. */
  label: string;
  badge: ReactNode;
  /** "Há uma versão nova de …". */
  text: string;
  /** "Mensagem: …", when the list of versions tells one. */
  message: string | null;
  actions: ReactNode;
  children?: ReactNode;
}

export function NewerVersionStrip({ label, badge, text, message, actions, children }: NewerVersionStripProps) {
  return (
    <section className="fc-newer-notice" aria-label={label}>
      <div className="fc-newer-notice-text">
        {badge}
        <Text as="p" variant="copy-14" className="fc-newer-notice-line">
          {text}
        </Text>
        {message ? (
          <Text as="p" variant="copy-14" emphasis="secondary" className="fc-newer-notice-line">
            {message}
          </Text>
        ) : null}
      </div>
      <div className="fc-newer-notice-actions">{actions}</div>
      {children}
    </section>
  );
}

/** The note that takes the place of the strip after the update, so the focus does not fall to the page when the buttons go away. */
export function UpdatedNote({ version }: { version: number }) {
  const note = useRef<HTMLDivElement>(null);
  useEffect(() => note.current?.focus(), []);
  return (
    <div ref={note} role="status" tabIndex={-1} className="fc-newer-updated">
      <Text as="span" variant="copy-14">
        {updatedText(version)}
      </Text>
    </div>
  );
}
