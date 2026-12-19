import { useEffect, useRef, type HTMLAttributes, type ReactNode } from 'react';
import { AlertIcon } from '../form/icons';
import './notice.css';
import './screen-error.css';

export interface ScreenErrorProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title' | 'role' | 'tabIndex'> {
  /** What happened, in one sentence. */
  title: ReactNode;
  /** What to do. */
  children: ReactNode;
  /** The way out, usually a small `Button` ("Tentar de novo"). */
  actions?: ReactNode;
}

/**
 * The error that takes the place of a screen that could not be drawn (estilos.md §7.7 and §14): the error note (-100
 * background, -900 text, 14px icon) with the actions below. It is an `alert` and takes the focus when it appears, so the
 * reader announces it and the keyboard starts at it.
 */
export function ScreenError({ title, actions, className, children, ...rest }: ScreenErrorProps) {
  const message = useRef<HTMLDivElement>(null);
  useEffect(() => {
    message.current?.focus();
  }, []);

  return (
    <div className={['fc-notice-block', 'fc-screen-error', className].filter(Boolean).join(' ')} {...rest}>
      <div ref={message} role="alert" tabIndex={-1} className="fc-notice fc-notice-error fc-screen-error-message">
        <AlertIcon size={14} />
        <div className="fc-notice-text">
          <p className="fc-notice-title">{title}</p>
          <div>{children}</div>
        </div>
      </div>
      {actions ? <div className="fc-notice-actions">{actions}</div> : null}
    </div>
  );
}
