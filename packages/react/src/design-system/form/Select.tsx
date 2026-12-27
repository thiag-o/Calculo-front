import * as RadixSelect from '@radix-ui/react-select';
import { forwardRef, useState, type FocusEventHandler } from 'react';
import { useFluxoPortal } from '../root';
import { FieldMessages, joinClasses, useFieldIds, type FieldProps } from './fieldStructure';
import { BrandIcon, ChevronDownIcon } from './icons';
import { Label } from './Label';
import './field.css';
import './select.css';

export interface SelectOption {
  /** Submitted value (cannot be empty). */
  value: string;
  label: string;
  /** Tooltip of the value while this option is the chosen one (e.g. a label the trigger cuts). */
  title?: string;
  disabled?: boolean;
  /** Heading the option goes under. Options of the same group come one after the other. */
  group?: string;
}

/** The options in the order given, the ones of the same group (one after the other) together. */
function grouped(options: readonly SelectOption[]): { group: string | undefined; options: SelectOption[] }[] {
  const groups: { group: string | undefined; options: SelectOption[] }[] = [];
  for (const option of options) {
    const last = groups[groups.length - 1];
    if (last && last.group === option.group) last.options.push(option);
    else groups.push({ group: option.group, options: [option] });
  }
  return groups;
}

function Item({ option }: { option: SelectOption }) {
  return (
    <RadixSelect.Item value={option.value} disabled={option.disabled} className="fc-select-item">
      <RadixSelect.ItemText>
        <span className="fc-select-item-text">{option.label}</span>
      </RadixSelect.ItemText>
      <RadixSelect.ItemIndicator className="fc-select-mark">
        <BrandIcon />
      </RadixSelect.ItemIndicator>
    </RadixSelect.Item>
  );
}

export interface SelectProps extends FieldProps {
  options: readonly SelectOption[];
  /** Controlled value. `''` goes back to the placeholder text. */
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Text while nothing is chosen. Default: "Selecione". */
  placeholder?: string;
  /** Name on form submission. */
  name?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  onBlur?: FocusEventHandler<HTMLButtonElement>;
  'aria-describedby'?: string;
  /** Classes of the field container (label, trigger and messages). */
  className?: string;
}

/**
 * Single-option select (Radix Select) with label, tooltip and error (estilos.md §7.2).
 * Keyboard: Enter, Space and the arrows open; arrows and typing navigate; Enter picks; Esc closes and gives focus back.
 * The list opens in the module root portal container, so it must be inside `<FluxoRoot>`.
 * The `ref` goes to the trigger, so react-hook-form can focus the field with an error (use with `Controller`).
 */
export const Select = forwardRef<HTMLButtonElement, SelectProps>(function Select(
  {
    label,
    tooltip,
    error,
    options,
    value,
    defaultValue,
    onValueChange,
    placeholder = 'Selecione',
    name,
    required,
    disabled,
    id,
    onBlur,
    'aria-describedby': externalDescribedBy,
    className,
  },
  ref,
) {
  const ids = useFieldIds(id, tooltip, error, externalDescribedBy);
  const portal = useFluxoPortal();
  const [ownValue, setOwnValue] = useState(defaultValue);
  const chosen = options.find((option) => option.value === (value ?? ownValue));

  return (
    <div className={joinClasses('fc-field', className)}>
      <Label htmlFor={ids.id}>{label}</Label>
      <RadixSelect.Root
        value={value}
        defaultValue={defaultValue}
        onValueChange={(next) => {
          setOwnValue(next);
          onValueChange?.(next);
        }}
        name={name}
        required={required}
        disabled={disabled}
      >
        <RadixSelect.Trigger
          ref={ref}
          id={ids.id}
          className="fc-select-trigger"
          aria-invalid={ids.invalid || undefined}
          aria-describedby={ids.describedBy}
          onBlur={onBlur}
        >
          {/* Radix drops the className of Select.Value: the class goes on an element around it. */}
          <span className="fc-select-value" title={chosen?.title}>
            <RadixSelect.Value placeholder={placeholder} />
          </span>
          <RadixSelect.Icon className="fc-select-arrow">
            <ChevronDownIcon />
          </RadixSelect.Icon>
        </RadixSelect.Trigger>
        {portal && (
          <RadixSelect.Portal container={portal}>
            <RadixSelect.Content className="fc-select-content" position="popper" updatePositionStrategy="always" sideOffset={4} collisionPadding={8}>
              <RadixSelect.Viewport className="fc-select-list">
                {grouped(options).map(({ group, options: items }) => {
                  const rows = items.map((option) => <Item key={option.value} option={option} />);
                  return group === undefined ? (
                    rows
                  ) : (
                    <RadixSelect.Group key={group}>
                      <RadixSelect.Label className="fc-select-group-label">{group}</RadixSelect.Label>
                      {rows}
                    </RadixSelect.Group>
                  );
                })}
              </RadixSelect.Viewport>
            </RadixSelect.Content>
          </RadixSelect.Portal>
        )}
      </RadixSelect.Root>
      <FieldMessages ids={ids} tooltip={tooltip} error={error} />
    </div>
  );
});
