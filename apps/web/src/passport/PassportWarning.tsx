import type { ReactNode } from 'react';
import { Icon } from '../ui/icons';

/** Lời cảnh báo trên trang giấy. Chỉ đặt role khi lời này vừa hiện ra và cần đọc lên ngay. */
export function PassportWarning({ role, children }: { role?: 'alert'; children: ReactNode }) {
  return (
    <p role={role} className="passport-warning">
      <Icon name="warning" size={22} />
      <span>{children}</span>
    </p>
  );
}
