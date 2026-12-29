import {
  neutralStamp,
  STAMP_BOX,
  STAMP_WEAR,
  stampDrawings,
  type StampLetters,
  type StampMark,
} from './stamp-drawings';
import './stamp.css';

interface Props {
  /** Mã điểm dừng (stopId). Mã chưa có hình thì hiện dấu chung. */
  id: string;
  /** Cạnh của ô vuông chứa dấu, tính bằng px. */
  size: number;
  /** false: ô in sẵn còn trống, chỉ có viền nhạt và tên. */
  earned: boolean;
  /** Chỉ đặt khi bên cạnh không có chữ nói cùng điều đó. */
  label?: string;
}

const drawingOf = (id: string) =>
  Object.hasOwn(stampDrawings, id) ? stampDrawings[id]! : neutralStamp;

const paint = (kind: 'paper' | undefined) => (kind ? 'var(--stamp-paper)' : 'currentColor');

function Mark({ d, paint: kind, stroke, dash }: StampMark) {
  if (!stroke) return <path d={d} fill={paint(kind)} />;
  return <path d={d} stroke={paint(kind)} strokeWidth={stroke} strokeDasharray={dash} />;
}

function Letters({ text, y, size, width, paint: kind }: StampLetters) {
  return (
    <text
      y={y}
      fontSize={size}
      fill={paint(kind)}
      textLength={width}
      lengthAdjust={width && 'spacingAndGlyphs'}
    >
      {text}
    </text>
  );
}

/** Con dấu của một điểm dừng. Không biết gì về hộ chiếu nên màn nào cũng dùng được. */
export function Stamp({ id, size, earned, label }: Props) {
  const { ink, tilt, outline, marks, letters = [], name } = drawingOf(id);
  return (
    <svg
      className={`stamp${earned ? '' : ' stamp-empty'}`}
      viewBox={STAMP_BOX}
      width={size}
      height={size}
      style={earned ? { color: `var(--ui-${ink})`, rotate: `${tilt}deg` } : undefined}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <path className="stamp-outline" d={outline} />
      {earned && marks.map((mark) => <Mark key={mark.d} {...mark} />)}
      {earned && letters.map((line) => <Letters key={line.text} {...line} />)}
      {earned && <path className="stamp-wear" d={STAMP_WEAR} transform={`rotate(${tilt * 38})`} />}
      {name && <Letters {...name} y={earned ? name.y : (name.emptyY ?? 5)} />}
    </svg>
  );
}
