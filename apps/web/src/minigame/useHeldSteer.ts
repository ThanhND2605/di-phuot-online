import { useEffect, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';

export type Steer = -1 | 0 | 1;

const keySteer: Record<string, -1 | 1> = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };

/**
 * Giữ để lái: phím hoặc nút bấm sau cùng thắng, thả ra thì về hướng còn đang giữ.
 * MiniGameDialog chỉ chuyển keydown, nên keyup phải nghe ở window.
 */
export function useHeldSteer(active: boolean, onSteer: (steer: Steer) => void) {
  const held = useRef<{ source: string; steer: -1 | 1 }[]>([]);
  const report = useRef(onSteer);
  useEffect(() => {
    report.current = onSteer;
  });
  const apply = () => report.current(held.current.at(-1)?.steer ?? 0);
  const release = (source: string) => {
    if (!held.current.some((entry) => entry.source === source)) return;
    held.current = held.current.filter((entry) => entry.source !== source);
    apply();
  };
  const hold = (source: string, steer: -1 | 1) => {
    if (held.current.some((entry) => entry.source === source)) return;
    held.current = [...held.current, { source, steer }];
    apply();
  };

  useEffect(() => {
    if (!active) return;
    const letGo = () => {
      if (!held.current.length) return;
      held.current = [];
      report.current(0);
    };
    const onKeyUp = (event: globalThis.KeyboardEvent) => {
      if (!held.current.some((entry) => entry.source === event.code)) return;
      held.current = held.current.filter((entry) => entry.source !== event.code);
      report.current(held.current.at(-1)?.steer ?? 0);
    };
    // Chuyển cửa sổ khi còn giữ phím thì không có keyup: phải tự thả tay lái.
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', letGo);
    document.addEventListener('visibilitychange', letGo);
    return () => {
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', letGo);
      document.removeEventListener('visibilitychange', letGo);
      held.current = [];
    };
  }, [active]);

  return {
    /** Trả về true khi phím này là phím lái. */
    onKeyDown(event: KeyboardEvent<HTMLElement>): boolean {
      const steer = keySteer[event.code];
      if (steer === undefined) return false;
      event.preventDefault();
      // Phím lặp cũng nhận: người chơi có thể đã giữ sẵn từ trước khi ván bắt đầu.
      hold(event.code, steer);
      return true;
    },
    button(steer: -1 | 1, current: Steer) {
      const source = `button${steer}`;
      return {
        'aria-pressed': current === steer,
        // Giữ tiêu điểm ở bảng chơi để phím vẫn dùng được sau khi chạm.
        onMouseDown: (event: MouseEvent) => event.preventDefault(),
        onContextMenu: (event: MouseEvent) => event.preventDefault(),
        onPointerDown: (event: PointerEvent<HTMLElement>) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          // Mỗi ngón một nguồn: nhấc một ngón không được thả hộ ngón còn lại.
          hold(`${source}:${event.pointerId}`, steer);
        },
        onPointerUp: (event: PointerEvent) => release(`${source}:${event.pointerId}`),
        onPointerCancel: (event: PointerEvent) => release(`${source}:${event.pointerId}`),
        onLostPointerCapture: (event: PointerEvent) => release(`${source}:${event.pointerId}`),
        // Enter hoặc trình đọc màn hình chỉ phát click: bấm một lần để lái, bấm nữa để thôi.
        onClick: (event: MouseEvent) => {
          if (event.detail !== 0) return;
          if (held.current.some((entry) => entry.source === source)) release(source);
          else {
            release(`button${-steer}`);
            hold(source, steer);
          }
        },
      };
    },
  };
}
