import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { Icon } from './icons';
import './ui.css';

const join = (...names: (string | undefined)[]) => names.filter(Boolean).join(' ');

/** Dấu tích ở góc thẻ, để biết đang chọn thẻ nào mà không cần phân biệt màu. */
function Tick({ square }: { square?: boolean }) {
  return (
    <span className={join('ui-tick', square ? 'ui-tick-square' : undefined)} aria-hidden="true">
      <Icon name="check" size={16} />
    </span>
  );
}

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-pressed'> & {
  selected: boolean;
  /** chip: một dòng chữ ngắn, dấu tích đứng trước; không có thì là thẻ, dấu tích ở góc. */
  shape?: 'chip';
};

/** Thẻ bấm để chọn, đặt trên nền chàm. */
export function ChoiceButton({ selected, shape, className, children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      aria-pressed={selected}
      className={join('ui-choice', shape && `ui-choice-${shape}`, className)}
    >
      {children}
      <Tick />
    </button>
  );
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'children'> & {
  type: 'radio' | 'checkbox';
  children: ReactNode;
};

/** Thẻ chọn có ô nhập thật: ô phủ kín thẻ nên chạm chỗ nào cũng trúng, và viền bàn phím ôm cả thẻ. */
export function ChoiceInput({ type, className, children, ...rest }: InputProps) {
  return (
    <label className={join('ui-choice', className)}>
      <input {...rest} type={type} />
      {children}
      <Tick square={type === 'checkbox'} />
    </label>
  );
}

type SwatchProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'aria-label' | 'aria-pressed' | 'children' | 'color' | 'style'
> & {
  /** Tên màu cho trình đọc màn hình và người không phân biệt được màu. */
  label: string;
  color: string;
  selected: boolean;
};

/** Ô màu tròn; ô đang chọn có vòng ngoài và dấu tích. */
export function Swatch({ label, color, selected, className, ...rest }: SwatchProps) {
  return (
    <button
      type="button"
      title={label}
      {...rest}
      aria-label={label}
      aria-pressed={selected}
      className={join('ui-swatch', className)}
      style={{ background: color }}
    >
      {selected && <Icon name="check" size={22} />}
    </button>
  );
}
