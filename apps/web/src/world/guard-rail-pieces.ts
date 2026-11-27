import {
  sampleRouteAt,
  STEER_SHOULDER_M,
  type GuardRailSegment,
  type RoutePointLike,
} from '@phuot/shared';

export type GuardRailPiece = {
  kind: 'wall' | 'post';
  x: number;
  y: number;
  baseM: number;
  headingRad: number;
  distM: number;
  widthM: number;
  heightM: number;
  lengthM: number;
};

export function guardRailPieces(
  points: readonly RoutePointLike[],
  spans: GuardRailSegment['spans'],
  roadHalfWidthM: number,
  groundElevM: (x: number, y: number) => number,
): GuardRailPiece[] {
  const pieces: GuardRailPiece[] = [];
  const place = (kind: GuardRailPiece['kind'], distM: number, side: number, lengthM: number) => {
    const p = sampleRouteAt(points, distM);
    // Keep the stone's inner face at the same shoulder boundary used by collision.
    const lateral = side * (roadHalfWidthM + STEER_SHOULDER_M + 0.225);
    const x = p.x + Math.cos(p.headingRad) * lateral;
    const y = p.y - Math.sin(p.headingRad) * lateral;
    pieces.push({
      kind,
      x,
      y,
      baseM: groundElevM(x, y),
      headingRad: p.headingRad,
      distM,
      widthM: kind === 'wall' ? 0.45 : 0.22,
      heightM: kind === 'wall' ? 0.6 : 0.9,
      lengthM,
    });
  };
  for (const span of spans) {
    const length = span.toM - span.fromM;
    if (length <= 0) continue;
    const count = Math.ceil(length / 2);
    const step = length / count;
    for (let i = 0; i < count; i++)
      place('wall', span.fromM + (i + 0.5) * step, span.side, Math.max(step * 0.9, step - 0.035));
    const intervals = Math.ceil(length / 10);
    for (let i = 0; i <= intervals; i++)
      place('post', span.fromM + (i * length) / intervals, span.side, 0.22);
  }
  return pieces;
}
