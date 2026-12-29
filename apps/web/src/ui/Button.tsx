import type { ButtonHTMLAttributes, Ref } from 'react';
import './ui.css';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /**
   * primary: nút chính màu nghệ, mỗi màn một nút; solid: nút phụ nền chàm; outline: nút phụ khi
   * nền đã là chàm hoặc kem; thick, pink, teal: nút thao tác nhanh, dày và lún xuống khi bấm.
   */
  variant?: 'primary' | 'solid' | 'outline' | 'thick' | 'pink' | 'teal';
  /** compact: nút chính bản gọn; tile: hình trên chữ dưới; icon, round: chỉ có hình, cần aria-label. */
  shape?: 'compact' | 'tile' | 'icon' | 'round';
  ref?: Ref<HTMLButtonElement>;
};

export function Button({ variant = 'solid', shape, className, ...rest }: Props) {
  return (
    <button
      type="button"
      {...rest}
      className={[`ui-button ui-button-${variant}`, shape && `ui-button-${shape}`, className]
        .filter(Boolean)
        .join(' ')}
    />
  );
}
