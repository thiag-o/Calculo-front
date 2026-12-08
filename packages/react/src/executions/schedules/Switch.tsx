import { useId } from 'react';
import { Tooltip, textClasses } from '../../design-system';

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** The accessible name. With `showLabel`, it is also shown beside the switch. */
  label: string;
  showLabel?: boolean;
  /** The change is on its way: the switch ignores clicks and says it is busy, without losing focus. */
  busy?: boolean;
  disabled?: boolean;
  /**
   * The switch cannot be turned on now, and says why (estilos.md §14): it stays focusable (`aria-disabled`), with the reason as
   * its description and in a tooltip (focus and hover, Esc closes), and ignores clicks.
   */
  disabledReason?: string;
}

/**
 * Switch, 32×18 pill (estilos.md §7.2), as a `button` with `role="switch"`: Space and Enter toggle. It only lives in the
 * schedules for now; it goes to the design system when another screen needs one.
 */
export function Switch({ checked, onCheckedChange, label, showLabel = false, busy = false, disabled = false, disabledReason }: SwitchProps) {
  const id = useId();
  const reasonId = useId();
  const button = (
    <button
      id={id}
      type="button"
      role="switch"
      className="fc-schedules-switch"
      aria-checked={checked}
      aria-label={showLabel ? undefined : label}
      aria-busy={busy || undefined}
      aria-disabled={disabledReason ? true : undefined}
      aria-describedby={disabledReason ? reasonId : undefined}
      disabled={disabled}
      onClick={() => {
        if (!busy && !disabledReason) onCheckedChange(!checked);
      }}
    >
      <span className="fc-schedules-switch-knob" aria-hidden="true" />
    </button>
  );
  const control = disabledReason ? <Tooltip content={disabledReason}>{button}</Tooltip> : button;
  const reason = disabledReason ? (
    <span id={reasonId} hidden>
      {disabledReason}
    </span>
  ) : null;
  if (!showLabel) {
    return (
      <>
        {control}
        {reason}
      </>
    );
  }
  return (
    <div className="fc-schedules-switch-field">
      {control}
      <label htmlFor={id} className={textClasses({ variant: 'copy-14' })}>
        {label}
      </label>
      {reason}
    </div>
  );
}
