import { useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import type { RhythmJudgement, RhythmNote } from '@phuot/shared';
import { t } from '../i18n';

export interface RhythmLane {
  label: string;
  keyHint: string;
  color: string;
  /** Hình riêng của làn, dùng chung cho nốt và nút để không phải phân biệt bằng màu. */
  mark: ReactNode;
  codes: readonly string[];
}

export interface RhythmPress {
  lane: number;
  atMs: number;
}

interface Props {
  notes: readonly RhythmNote[];
  /** Theo chỉ số nốt; null hoặc thiếu là chưa chấm, nên kết quả có thể đến từ ngoài ván này. */
  verdicts: readonly (RhythmJudgement | null)[];
  windowMs: number;
  elapsedMs: number;
  lanes: readonly RhythmLane[];
  press: RhythmPress | undefined;
  onPress(lane: number): void;
  /** Nốt của bạn chơi đôi: chỉ để xem, nên không được trông như nốt cần bấm. */
  partner?: { name: string; owns(index: number): boolean };
  scene: ReactNode;
  score: ReactNode;
}

const LEAD_MS = 2000;
const LINE_PERCENT = 76;
const PERCENT_PER_MS = LINE_PERCENT / LEAD_MS;
const STEP_MS = 400;
const HIT_LINGER_MS = 350;
export const PRESS_SHOWN_MS = 160;

const motionQuery = '(prefers-reduced-motion: reduce)';
function watchMotion(notify: () => void) {
  const query = window.matchMedia(motionQuery);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
}
export function useReducedMotion() {
  return useSyncExternalStore(watchMotion, () => window.matchMedia(motionQuery).matches);
}

/** Trả về làn của phím vừa bấm; phím giữ đè vẫn bị chặn cuộn trang nhưng không tính là bấm. */
export function pressedLane(
  event: KeyboardEvent<HTMLElement>,
  lanes: readonly RhythmLane[],
): number | undefined {
  if (event.ctrlKey || event.metaKey || event.altKey) return undefined;
  const lane = lanes.findIndex(({ codes }) => codes.includes(event.code));
  if (lane < 0) return undefined;
  event.preventDefault();
  return event.repeat ? undefined : lane;
}

/** Nấc rời nhảy thẳng vào vạch đúng lúc vùng trúng mở, nên không cần theo dõi chuyển động. */
function steppedOffset(leftMs: number, windowMs: number) {
  if (Math.abs(leftMs) <= windowMs) return 0;
  const beyond = Math.abs(leftMs) - windowMs;
  return Math.sign(leftMs) * (windowMs + (Math.ceil(beyond / STEP_MS) - 0.5) * STEP_MS);
}

export function RhythmBoard({
  notes,
  verdicts,
  windowMs,
  elapsedMs,
  lanes,
  press,
  onPress,
  partner,
  scene,
  score,
}: Props) {
  const reduced = useReducedMotion();
  const latest = verdicts.reduce<RhythmJudgement | null>(
    // Dòng phản hồi nói về cú bấm của mình; kết quả của bạn chơi hiện trên nốt của họ.
    (last, entry, index) => (partner?.owns(index) ? last : (entry ?? last)),
    null,
  );
  const pressed = press && elapsedMs - press.atMs < PRESS_SHOWN_MS ? press.lane : undefined;
  const laneWidth = 100 / lanes.length;

  return (
    <div className="rhythm" data-lanes={lanes.length}>
      <div className="rhythm-side">
        {scene}
        <p className="rhythm-score">{score}</p>
        {/* Chỉ đổi khi có nốt được chấm, không theo khung hình, nên trình đọc màn hình không bị ngập. */}
        <p
          role="status"
          className="rhythm-status"
          data-testid="rhythm-status"
          data-verdict={latest ?? 'none'}
        >
          {latest && <span aria-hidden="true">{latest === 'hit' ? '✓ ' : '✗ '}</span>}
          {t(latest ? `minigame.rhythm.${latest}` : 'minigame.rhythm.ready')}
        </p>
      </div>
      <div className="rhythm-main">
        <div className="rhythm-track" aria-hidden="true">
          {lanes.map((lane, index) => (
            <div
              key={lane.label}
              className="rhythm-lane"
              data-pressed={index === pressed}
              style={{ left: `${index * laneWidth}%`, width: `${laneWidth}%` }}
            />
          ))}
          <div
            className="rhythm-window"
            data-testid="rhythm-window"
            style={{
              top: `${LINE_PERCENT - windowMs * PERCENT_PER_MS}%`,
              height: `${2 * windowMs * PERCENT_PER_MS}%`,
            }}
          />
          <div className="rhythm-line" style={{ top: `${LINE_PERCENT}%` }} />
          {notes.map((note, index) => {
            const leftMs = note.atMs - elapsedMs;
            const verdict = verdicts[index] ?? null;
            const theirs = partner?.owns(index) ?? false;
            const lingerMs = verdict === 'hit' && !theirs ? windowMs + HIT_LINGER_MS : LEAD_MS / 2;
            if (leftMs > LEAD_MS * 1.1 || leftMs < -lingerMs) return null;
            const offsetMs =
              // Kết quả của bạn tới trễ theo mạng: để nốt trôi tiếp thay vì giật ngược về vạch.
              // Nốt nhận thay có thể đã có kết quả từ trước khi tới vạch, nên cũng phải trôi tiếp.
              verdict === 'hit' && !theirs && leftMs <= windowMs
                ? 0
                : reduced
                  ? steppedOffset(leftMs, windowMs)
                  : leftMs;
            return (
              <div
                key={index}
                className="rhythm-note"
                data-testid="rhythm-note"
                data-index={index}
                data-lane={note.lane}
                data-verdict={verdict ?? 'none'}
                data-partner={theirs || undefined}
                data-now={!theirs && verdict === null && Math.abs(leftMs) <= windowMs}
                style={{
                  left: `${(note.lane + 0.5) * laneWidth}%`,
                  top: `${LINE_PERCENT - offsetMs * PERCENT_PER_MS}%`,
                  color: lanes[note.lane]?.color,
                }}
              >
                {verdict === null ? lanes[note.lane]?.mark : verdict === 'hit' ? '✓' : '✗'}
                {theirs && <span className="rhythm-owner">{partner?.name}</span>}
              </div>
            );
          })}
        </div>
        <div className="rhythm-pad">
          {lanes.map((lane, index) => (
            <button
              key={lane.label}
              type="button"
              className="poi-button rhythm-button"
              data-pressed={index === pressed}
              // Chấm ngay khi chạm: chờ click thì trễ đúng bằng thời gian nhấc ngón tay.
              onPointerDown={(event) => {
                if (event.button === 0) onPress(index);
              }}
              // Giữ tiêu điểm ở bảng chơi để phím vẫn dùng được sau khi chạm.
              onMouseDown={(event) => event.preventDefault()}
              // Nút đang có tiêu điểm: Space chỉ sinh click lúc nhả phím, quá trễ cho trò nhịp.
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                if (!event.repeat) onPress(index);
              }}
              // detail 0 là click từ công nghệ hỗ trợ; click thật đã được tính ở pointerdown.
              onClick={(event) => {
                if (event.detail === 0) onPress(index);
              }}
            >
              <span className="rhythm-mark" style={{ color: lane.color }} aria-hidden="true">
                {lane.mark}
              </span>
              <span className={lanes.length > 3 ? 'sr-only' : undefined}>{lane.label}</span>
              <kbd>{lane.keyHint}</kbd>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
