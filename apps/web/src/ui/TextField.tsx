import { useId, type InputHTMLAttributes, type Ref } from 'react';
import { Icon } from './icons';
import './ui.css';

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'aria-describedby' | 'aria-invalid' | 'children'
> & {
  label: string;
  hint?: string;
  error?: string;
  ref?: Ref<HTMLInputElement>;
};

export function TextField({ label, hint, error, id, className, ...rest }: Props) {
  const ownId = useId();
  const field = id ?? ownId;
  const described = [hint && `${field}-hint`, error && `${field}-error`].filter(Boolean).join(' ');
  return (
    <div className={`ui-field${className ? ` ${className}` : ''}`}>
      <label htmlFor={field}>{label}</label>
      <input
        type="text"
        {...rest}
        id={field}
        aria-invalid={error ? true : undefined}
        aria-describedby={described || undefined}
      />
      {hint && <p id={`${field}-hint`}>{hint}</p>}
      {error && (
        <p id={`${field}-error`} className="ui-field-error" role="alert">
          <Icon name="warning" size={20} />
          {error}
        </p>
      )}
    </div>
  );
}
