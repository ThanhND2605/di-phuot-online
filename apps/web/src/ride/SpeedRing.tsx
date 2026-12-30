import { useGameStore } from '../state/game-store';

/** The ring is full at the top speed of the fastest bike for rent. */
const RING_FULL_KMH = 80;
/** Three quarters of a circle, open at the bottom. */
const RING = 'M-41 41A58 58 0 1 1 41 41';

/** The speed as a ring: around the gas on a phone, around the number on a computer. */
export function SpeedRing() {
  const percent = useGameStore((s) =>
    Math.min(100, Math.round(((s?.speedKmh ?? 0) / RING_FULL_KMH) * 100)),
  );
  return (
    <svg className="touch-ring" viewBox="-64 -64 128 128" aria-hidden="true">
      <path className="touch-ring-track" d={RING} />
      {/* Not drawn at rest: a round line end shows as a dot even without any length. */}
      {percent > 0 && (
        <path
          className="touch-ring-speed"
          d={RING}
          pathLength="100"
          strokeDasharray={`${percent} 200`}
        />
      )}
    </svg>
  );
}
