export type ObstacleKind = 'tree' | 'house' | 'rock' | 'terrace' | 'corn';

export type Obstacle =
  | { shape: 'circle'; kind: ObstacleKind; x: number; y: number; radiusM: number }
  | {
      shape: 'box';
      kind: ObstacleKind;
      x: number;
      y: number;
      halfWidthM: number;
      halfLengthM: number;
      // Length: (sin h, cos h); width: (cos h, -sin h).
      headingRad: number;
    };

export const BIKE_RADIUS_M = 0.5;
export const CORN_MAX_SPEED_MPS = 12 / 3.6;

export const isSolidObstacle = (kind: ObstacleKind): boolean => kind !== 'corn';

export function sweepObstacles(
  obstacles: readonly Obstacle[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): { t: number; normalX: number; normalY: number; obstacle: Obstacle } | null {
  void [obstacles, x0, y0, x1, y1];
  throw new Error('not implemented');
}

export function insideObstacle(obstacle: Obstacle, x: number, y: number): boolean {
  void [obstacle, x, y];
  throw new Error('not implemented');
}
