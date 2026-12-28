import type { ButtonHTMLAttributes, Ref } from 'react';
import './ui.css';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** primary: nút chính màu nghệ, mỗi màn một nút; solid: nút phụ nền chàm. */
  variant?: 'primary' | 'solid';
  ref?: Ref<HTMLButtonElement>;
};

export function Button({ variant = 'solid', className, ...rest }: Props) {
  return (
    <button
      type="button"
      {...rest}
      className={`ui-button ui-button-${variant}${className ? ` ${className}` : ''}`}
    />
  );
}
