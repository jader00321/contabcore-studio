import { useState, type ChangeEventHandler, type Ref } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export interface PasswordInputProps {
  value: string;
  onChange: ChangeEventHandler<HTMLInputElement>;
  inputRef?: Ref<HTMLInputElement>;
  testId?: string;
  toggleTestId?: string;
  id?: string;
  name?: string;
  placeholder?: string;
  required?: boolean;
  autoFocus?: boolean;
  autoComplete?: string;
  disabled?: boolean;
  maxLength?: number;
  minLength?: number;
  inputMode?: 'text' | 'numeric' | 'tel' | 'email' | 'search' | 'url';
  pattern?: string;
  ariaLabel?: string;
  title?: string;
  containerClassName?: string;
  inputClassName?: string;
  showLabel?: string;
  hideLabel?: string;
}

/** Input de contraseña o PIN con botón lateral animado de ojo para alternar visibilidad. */
export function PasswordInput({
  value,
  onChange,
  inputRef,
  testId,
  toggleTestId,
  id,
  name,
  placeholder,
  required,
  autoFocus,
  autoComplete,
  disabled,
  maxLength,
  minLength,
  inputMode,
  pattern,
  ariaLabel,
  title,
  containerClassName = 'relative mt-1',
  inputClassName = 'cc-input mt-0 pr-9',
  showLabel = 'Mostrar contenido oculto',
  hideLabel = 'Ocultar contenido',
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className={containerClassName}>
      <input
        ref={inputRef}
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        data-testid={testId}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        required={required}
        autoFocus={autoFocus}
        autoComplete={autoComplete}
        disabled={disabled}
        maxLength={maxLength}
        minLength={minLength}
        inputMode={inputMode}
        pattern={pattern}
        aria-label={ariaLabel}
        title={title}
        className={inputClassName}
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        data-testid={toggleTestId ?? (testId ? `${testId}-toggle-visibility` : undefined)}
        aria-label={visible ? hideLabel : showLabel}
        aria-pressed={visible}
        title={visible ? 'Ocultar' : 'Mostrar'}
        onClick={() => setVisible((prev) => !prev)}
        className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-slate-500 transition-colors hover:text-brand focus:outline-none disabled:cursor-not-allowed disabled:opacity-40"
      >
        <span
          key={visible ? 'eye-off' : 'eye-on'}
          className="cc-eye-toggle-active relative inline-flex h-4 w-4 items-center justify-center"
        >
          <Eye
            className={`absolute h-4 w-4 transition-all duration-200 ease-out ${
              visible ? 'scale-75 rotate-12 opacity-0' : 'scale-100 rotate-0 opacity-100'
            }`}
            strokeWidth={1.75}
          />
          <EyeOff
            className={`absolute h-4 w-4 transition-all duration-200 ease-out ${
              visible ? 'scale-100 rotate-0 opacity-100' : 'scale-75 -rotate-12 opacity-0'
            }`}
            strokeWidth={1.75}
          />
        </span>
      </button>
    </div>
  );
}
