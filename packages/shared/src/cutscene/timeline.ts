import type { Actor, Cutscene, Local } from './schema.ts';

export interface CutsceneState {
  done: boolean;
  shotIndex: number;
  shotTimeS: number;
  camera: { position: Local; lookAt: Local };
  actors: (Pick<Actor, 'id' | 'kind' | 'look'> & Omit<Actor['keyframes'][number], 'atS'>)[];
  subtitleKeys: string[];
}

export function cutsceneDurationS(c: Cutscene): number {
  return c.shots.reduce((sum, shot) => sum + shot.durationS, 0);
}

function requireTime(tS: number): void {
  if (Number.isNaN(tS)) throw new RangeError('Cutscene time must not be NaN');
}

export function cutsceneProgress(c: Cutscene, tS: number): number {
  requireTime(tS);
  return Math.min(1, Math.max(0, tS / cutsceneDurationS(c)));
}

function interval<T extends { atS: number }>(frames: T[], time: number): [T, T, number] {
  const first = frames[0]!;
  if (time <= first.atS) return [first, first, 0];
  for (let i = 1; i < frames.length; i++) {
    const next = frames[i]!;
    if (time < next.atS) {
      const previous = frames[i - 1]!;
      return [previous, next, (time - previous.atS) / (next.atS - previous.atS)];
    }
  }
  const last = frames[frames.length - 1]!;
  return [last, last, 0];
}

function lerp(a: number, b: number, f: number): number {
  return a * (1 - f) + b * f;
}

function local(a: Local, b: Local, f: number): Local {
  return {
    right: lerp(a.right, b.right, f),
    up: lerp(a.up, b.up, f),
    forward: lerp(a.forward, b.forward, f),
  };
}

function heading(a: number, b: number, f: number): number {
  if (f === 0) return a;
  const turn = 2 * Math.PI;
  const delta = ((b % turn) - (a % turn)) % turn;
  const shortest = delta > Math.PI ? delta - turn : delta < -Math.PI ? delta + turn : delta;
  return (a % turn) + shortest * f;
}

/** Pure presentation state for schema-validated data. Subtitle intervals are [fromS, toS). */
export function evaluateCutscene(c: Cutscene, tS: number): CutsceneState {
  requireTime(tS);
  const duration = cutsceneDurationS(c);
  const done = tS >= duration;
  const time = Math.min(duration, Math.max(0, tS));
  let shotIndex = 0;
  let start = 0;
  while (shotIndex < c.shots.length - 1 && time >= start + c.shots[shotIndex]!.durationS) {
    start += c.shots[shotIndex]!.durationS;
    shotIndex++;
  }
  const shot = c.shots[shotIndex]!;
  const shotTimeS = done ? shot.durationS : time - start;
  const [a, b, f] = interval(shot.camera.keyframes, shotTimeS);
  return {
    done,
    shotIndex,
    shotTimeS,
    camera: { position: local(a.position, b.position, f), lookAt: local(a.lookAt, b.lookAt, f) },
    actors: shot.actors.map(({ id, kind, look, keyframes }) => {
      const [a, b, f] = interval(keyframes, shotTimeS);
      return {
        id,
        kind,
        look,
        position: local(a.position, b.position, f),
        headingRad: heading(a.headingRad, b.headingRad, f),
        action: a.action,
      };
    }),
    subtitleKeys: shot.subtitles
      .filter(({ fromS, toS }) => fromS <= shotTimeS && shotTimeS < toS)
      .map(({ key }) => key),
  };
}
