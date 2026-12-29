import type { ProgressHTMLAttributes } from 'react';
import './ui.css';

/** Vạch đo: độ bền, thể tích, cân nặng. Luôn đi kèm con số vì vạch chỉ để liếc nhanh. */
export function Meter({ className, ...rest }: ProgressHTMLAttributes<HTMLProgressElement>) {
  return <progress {...rest} className={`ui-meter${className ? ` ${className}` : ''}`} />;
}
