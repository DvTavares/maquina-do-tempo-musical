import { useId, useState, type ReactNode } from 'react';

export interface Suggestion {
  key: string;
  label: string;
  sub?: string;
  art?: ReactNode;
}

/** Campo de texto com sugestões tocáveis (nomes e capas já cadastrados). */
export function Autocomplete({
  id,
  value,
  onChange,
  onPick,
  onBlur,
  suggestions,
  placeholder,
  ariaLabel,
  autoCapitalize = 'words',
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  onPick: (key: string) => void;
  onBlur?: () => void;
  suggestions: Suggestion[];
  placeholder?: string;
  ariaLabel?: string;
  autoCapitalize?: string;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const show = open && suggestions.length > 0;
  return (
    <div className="ac">
      <input
        id={id}
        className="input"
        type="text"
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize={autoCapitalize}
        spellCheck={false}
        enterKeyHint="next"
        role="combobox"
        aria-expanded={show}
        aria-controls={show ? listId : undefined}
        aria-autocomplete="list"
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          onBlur?.();
        }}
        onChange={(e) => {
          setOpen(true);
          onChange(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
      />
      {show && (
        <ul className="ac-list" id={listId} role="listbox" aria-label="Sugestões já cadastradas">
          {suggestions.map((s) => (
            <li key={s.key} role="option" aria-selected="false">
              <button
                type="button"
                className="ac-item"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick(s.key);
                  setOpen(false);
                }}
              >
                {s.art}
                <span>
                  <strong>{s.label}</strong>
                  {s.sub && <small>{s.sub}</small>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
