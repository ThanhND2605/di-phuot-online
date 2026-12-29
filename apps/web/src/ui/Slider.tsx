import { useId, type CSSProperties, type InputHTMLAttributes, type Ref } from 'react';
import './ui.css';

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'min' | 'max' | 'aria-valuetext' | 'style'
> & {
  label: string;
  value: number;
  min: number;
  max: number;
  /** Giá trị như người chơi đọc, ví dụ "6:12"; trình đọc màn hình cũng đọc câu này. */
  valueText?: string;
  /** fill: tô tới núm, cho âm lượng; day: dải trời từ sáng tới tối, cho giờ trong ngày. */
  track?: 'fill' | 'day';
  ref?: Ref<HTMLInputElement>;
};

export function Slider({
  label,
  value,
  min,
  max,
  valueText,
  track = 'fill',
  id,
  className,
  ...rest
}: Props) {
  const ownId = useId();
  const field = id ?? ownId;
  const at = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  return (
    <div
      className={`ui-slider ui-slider-${track}${className ? ` ${className}` : ''}`}
      style={{ '--ui-slider-at': at } as CSSProperties}
    >
      <label htmlFor={field}>
        {/* Thanh trượt đã đọc giá trị này, để lại trong tên thì bị đọc hai lần. */}
        {valueText && <strong aria-hidden="true">{valueText}</strong>}
        {label}
      </label>
      <input
        {...rest}
        id={field}
        type="range"
        min={min}
        max={max}
        value={value}
        aria-valuetext={valueText}
      />
    </div>
  );
}
