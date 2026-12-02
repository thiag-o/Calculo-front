import { TextField } from '../../design-system';
import type { StateKeyPart } from '../api';

export interface KeyFilterProps {
  parts: readonly StateKeyPart[];
  /** What is typed in each part, by name. */
  values: Readonly<Record<string, string>>;
  onChange: (values: Record<string, string>) => void;
  /** Enter applies the filter at once. */
  onSubmit: () => void;
}

/**
 * The filter of the statement by the key of a per-key state (E9-27): one field per part, with the part name; a date part
 * uses the browser date picker. The filter applies once every part has a value.
 */
export function KeyFilter({ parts, values, onChange, onSubmit }: KeyFilterProps) {
  return (
    <div role="group" aria-label="Filtrar o extrato pela chave" className="fc-statement-key">
      {parts.map((part) => (
        <TextField
          key={part.name}
          type={part.type === 'date' ? 'date' : 'search'}
          label={part.name}
          className="fc-statement-key-part"
          autoComplete="off"
          inputMode={part.type === 'integer' ? 'numeric' : undefined}
          value={values[part.name] ?? ''}
          onChange={(event) => onChange({ ...values, [part.name]: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onSubmit();
          }}
        />
      ))}
    </div>
  );
}

/** The key of the filter, with the parts in the order of the state; `undefined` while some part is empty. */
export function filterKey(parts: readonly StateKeyPart[], values: Readonly<Record<string, string>>): Record<string, string> | undefined {
  if (parts.length === 0) return undefined;
  const key: Record<string, string> = {};
  for (const part of parts) {
    const value = (values[part.name] ?? '').trim();
    if (value === '') return undefined;
    key[part.name] = value;
  }
  return key;
}
