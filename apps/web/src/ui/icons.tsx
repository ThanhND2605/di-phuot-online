import { ICON_BOX, iconShapes, type IconName, type IconShape } from './icon-shapes';
import './ui.css';

const paints = {
  ink: 'currentColor',
  accent: 'var(--ui-accent, currentColor)',
  pink: 'var(--ui-icon-pink, currentColor)',
};

interface Props {
  name: IconName;
  /** Chỉ đặt khi bên cạnh không có chữ nói cùng điều đó. */
  label?: string;
  size?: number;
  className?: string;
}

export function Icon({ name, label, size = 24, className }: Props) {
  const shapes: readonly IconShape[] = iconShapes[name];
  return (
    <svg
      className={`ui-icon${className ? ` ${className}` : ''}`}
      viewBox={ICON_BOX}
      width={size}
      height={size}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {shapes.map(({ d, paint, stroke }) =>
        stroke ? (
          <path
            key={d}
            d={d}
            fill="none"
            stroke={paints[paint]}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          <path key={d} d={d} fill={paints[paint]} fillRule="evenodd" />
        ),
      )}
    </svg>
  );
}
