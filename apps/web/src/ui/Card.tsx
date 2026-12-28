import type { HTMLAttributes } from 'react';
import './ui.css';

type Props = HTMLAttributes<HTMLDivElement> & {
  /** indigo: thẻ nổi trên cảnh; cream: giấy, thẻ đang chọn. */
  tone?: 'indigo' | 'cream';
};

export function Card({ tone = 'indigo', className, ...rest }: Props) {
  return <div {...rest} className={`ui-card ui-on-${tone}${className ? ` ${className}` : ''}`} />;
}
