import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

const DEFAULT_INPUT_CLASS =
  'w-full rounded-xl border border-[var(--borderline)] bg-[var(--canvas)] py-2.5 pl-3 pr-11 text-sm font-normal text-[var(--ink)] focus:outline-none focus:border-[var(--forest)]';

/**
 * Password field with show/hide toggle (Eye / EyeOff).
 * Hidden by default. Auth logic unchanged — only presentation.
 */
export default function PasswordInput({
  id,
  label,
  value,
  onChange,
  className = '',
  inputClassName = DEFAULT_INPUT_CLASS,
  autoComplete = 'current-password',
  required = false,
  minLength,
  placeholder,
  name,
  disabled = false,
}) {
  const genId = useId();
  const inputId = id || genId;
  const [visible, setVisible] = useState(false);

  return (
    <div className={className}>
      {label ? (
        <label htmlFor={inputId} className="block text-xs font-semibold text-[var(--ink)]">
          {label}
        </label>
      ) : null}
      <div className={`relative ${label ? 'mt-1.5' : ''}`}>
        <input
          id={inputId}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          className={inputClassName}
          value={value}
          onChange={onChange}
          required={required}
          minLength={minLength}
          placeholder={placeholder}
          disabled={disabled}
          spellCheck={false}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          title={visible ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-[var(--muted)] hover:text-[var(--ink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--forest)] transition-colors"
        >
          {visible ? (
            <EyeOff className="w-4 h-4" aria-hidden />
          ) : (
            <Eye className="w-4 h-4" aria-hidden />
          )}
        </button>
      </div>
    </div>
  );
}
