import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  ActorSchema,
  CutsceneSchema,
  ShotSchema,
  parseCutscene,
  type Cutscene,
  type Local,
} from './schema.ts';
import { cutsceneDurationS, cutsceneProgress, evaluateCutscene } from './timeline.ts';

const p = (n: number): Local => ({ right: n, up: n + 1, forward: -n });
function fixture(): Cutscene {
  const shot = {
    durationS: 4,
    camera: {
      keyframes: [
        { atS: 1, position: p(0), lookAt: p(2) },
        { atS: 3, position: p(8), lookAt: p(6) },
      ],
    },
    actors: [
      {
        id: 'rider',
        kind: 'rider' as const,
        keyframes: [
          { atS: 1, position: p(2), headingRad: (3 * Math.PI) / 4, action: 'walk' as const },
          { atS: 3, position: p(6), headingRad: (-3 * Math.PI) / 4, action: 'wave' as const },
        ],
      },
    ],
    subtitles: [
      { key: 'one', fromS: 1, toS: 2 },
      { key: 'two', fromS: 1.5, toS: 3 },
    ],
  };
  return { id: 'test-scene', shots: [shot, { ...ShotSchema.parse(shot), durationS: 3 }] };
}

describe('cutscene schema', () => {
  it('parses valid data and duration endpoints', () => {
    expect(parseCutscene(fixture())).toEqual(fixture());
    for (const durationS of [0.5, 20]) {
      expect(
        parseCutscene({
          id: 'limits',
          shots: [
            {
              durationS,
              camera: { keyframes: [{ atS: 0, position: p(0), lookAt: p(0) }] },
              actors: [],
              subtitles: [],
            },
          ],
        }).shots[0]!.durationS,
      ).toBe(durationS);
    }
  });

  const cases: [string, (c: Cutscene) => void, (string | number)[], string][] = [
    [
      'empty shots',
      (c) => {
        c.shots = [];
      },
      ['shots'],
      'Cutscene needs at least one shot',
    ],
    [
      'camera over duration',
      (c) => {
        c.shots[0]!.camera.keyframes[1]!.atS = 5;
      },
      ['shots', 0, 'camera', 'keyframes', 1, 'atS'],
      'Keyframe time must not exceed shot duration',
    ],
    [
      'actor over duration',
      (c) => {
        c.shots[0]!.actors[0]!.keyframes[1]!.atS = 5;
      },
      ['shots', 0, 'actors', 0, 'keyframes', 1, 'atS'],
      'Keyframe time must not exceed shot duration',
    ],
    [
      'equal camera times',
      (c) => {
        c.shots[0]!.camera.keyframes[1]!.atS = 1;
      },
      ['shots', 0, 'camera', 'keyframes', 1, 'atS'],
      'Keyframe times must be strictly increasing',
    ],
    [
      'decreasing actor times',
      (c) => {
        c.shots[0]!.actors[0]!.keyframes[1]!.atS = 0;
      },
      ['shots', 0, 'actors', 0, 'keyframes', 1, 'atS'],
      'Keyframe times must be strictly increasing',
    ],
    [
      'duplicate actor',
      (c) => {
        c.shots[0]!.actors.push(ActorSchema.parse(c.shots[0]!.actors[0]!));
      },
      ['shots', 0, 'actors', 1, 'id'],
      'Actor IDs must be unique within a shot',
    ],
    [
      'equal subtitle times',
      (c) => {
        c.shots[0]!.subtitles[0]!.fromS = 2;
      },
      ['shots', 0, 'subtitles', 0, 'toS'],
      'Subtitle fromS must be less than toS',
    ],
    [
      'reversed subtitle times',
      (c) => {
        c.shots[0]!.subtitles[0]!.fromS = 3;
      },
      ['shots', 0, 'subtitles', 0, 'toS'],
      'Subtitle fromS must be less than toS',
    ],
    [
      'subtitle over duration',
      (c) => {
        c.shots[0]!.subtitles[0]!.toS = 5;
      },
      ['shots', 0, 'subtitles', 0, 'toS'],
      'Subtitle end must not exceed shot duration',
    ],
    [
      'short duration',
      (c) => {
        c.shots[0]!.durationS = 0.49;
      },
      ['shots', 0, 'durationS'],
      'Shot duration must be at least 0.5 s',
    ],
    [
      'long duration',
      (c) => {
        c.shots[0]!.durationS = 20.01;
      },
      ['shots', 0, 'durationS'],
      'Shot duration must be at most 20 s',
    ],
    [
      'empty camera',
      (c) => {
        c.shots[0]!.camera.keyframes = [];
      },
      ['shots', 0, 'camera', 'keyframes'],
      'Camera needs at least one keyframe',
    ],
    [
      'empty actor frames',
      (c) => {
        c.shots[0]!.actors[0]!.keyframes = [];
      },
      ['shots', 0, 'actors', 0, 'keyframes'],
      'Actor needs at least one keyframe',
    ],
  ];
  it.each(cases)('rejects %s with a precise issue', (_name, change, path, message) => {
    const c = fixture();
    change(c);
    expect(() => parseCutscene(c)).toThrow(z.ZodError);
    const result = CutsceneSchema.safeParse(c);
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues).toContainEqual(expect.objectContaining({ path, message }));
  });

  it('rejects invalid IDs, nonfinite coordinates, negative times and unknown prop looks', () => {
    expect(() => parseCutscene({ ...fixture(), id: 'Not kebab' })).toThrow(
      'Cutscene ID must be kebab-case',
    );
    const c = fixture();
    c.shots[0]!.camera.keyframes[0]!.position.up = Infinity;
    expect(CutsceneSchema.safeParse(c).success).toBe(false);
    c.shots[0]!.camera.keyframes[0]!.position.up = 0;
    c.shots[0]!.actors[0]!.keyframes[0]!.atS = -1;
    expect(CutsceneSchema.safeParse(c).success).toBe(false);
    c.shots[0]!.actors = [
      {
        id: 'prop',
        kind: 'prop',
        look: 'unknown',
        keyframes: [{ atS: 0, position: p(0), headingRad: 0, action: 'idle' }],
      },
    ];
    expect(() => parseCutscene(c)).toThrow('Unknown prop look');
  });
});

describe('cutscene timeline', () => {
  it('interpolates camera, lookAt and actors with shortest heading and stepped action', () => {
    const state = evaluateCutscene(fixture(), 2);
    expect(state.camera).toEqual({ position: p(4), lookAt: p(4) });
    expect(state.actors[0]).toEqual({
      id: 'rider',
      kind: 'rider',
      look: undefined,
      position: p(4),
      headingRad: Math.PI,
      action: 'walk',
    });
    expect(evaluateCutscene(fixture(), 3).actors[0]!.action).toBe('wave');
    const c = fixture();
    c.shots[0]!.actors[0]!.keyframes.reverse();
    c.shots[0]!.actors[0]!.keyframes[0]!.atS = 1;
    c.shots[0]!.actors[0]!.keyframes[1]!.atS = 3;
    expect(evaluateCutscene(c, 2).actors[0]!.headingRad).toBeCloseTo(-Math.PI);
  });

  it('holds endpoints, handles single keyframes, and returns fresh data', () => {
    const c = fixture();
    const before = parseCutscene(c);
    expect(evaluateCutscene(c, 0).camera.position).toEqual(p(0));
    expect(evaluateCutscene(c, 3.5).camera.position).toEqual(p(8));
    expect(evaluateCutscene(c, 0).actors[0]!.position).toEqual(p(2));
    expect(evaluateCutscene(c, 3.5).actors[0]!.position).toEqual(p(6));
    c.shots[0]!.camera.keyframes.splice(1);
    c.shots[0]!.actors[0]!.keyframes.splice(1);
    const snapshot = parseCutscene(c);
    const result = evaluateCutscene(c, 2);
    expect(result.camera.position).toEqual(p(0));
    expect(result.actors[0]!.position).toEqual(p(2));
    result.camera.position.right = 999;
    result.actors[0]!.position.up = 999;
    expect(c).toEqual(snapshot);
    expect(before.shots[0]!.camera.keyframes).toHaveLength(2);
  });

  it('switches shots at the exact boundary and clamps time', () => {
    const c = fixture();
    expect(cutsceneDurationS(c)).toBe(7);
    expect(evaluateCutscene(c, 3.999).shotIndex).toBe(0);
    expect(evaluateCutscene(c, 4)).toMatchObject({
      shotIndex: 1,
      shotTimeS: 0,
      done: false,
      camera: { position: p(0) },
    });
    expect(evaluateCutscene(c, -5)).toEqual(evaluateCutscene(c, 0));
    for (const t of [7, 8, Infinity]) {
      expect(evaluateCutscene(c, t)).toMatchObject({
        shotIndex: 1,
        shotTimeS: 3,
        done: true,
        camera: { position: p(8) },
      });
      expect(evaluateCutscene(c, t).actors[0]!.action).toBe('wave');
      expect(cutsceneProgress(c, t)).toBe(1);
    }
    expect(cutsceneProgress(c, -Infinity)).toBe(0);
    expect(cutsceneProgress(c, 3.5)).toBe(0.5);
    expect(() => evaluateCutscene(c, NaN)).toThrow(RangeError);
    expect(() => cutsceneProgress(c, NaN)).toThrow(RangeError);
  });

  it.each([
    [0, []],
    [1, ['one']],
    [1.5, ['one', 'two']],
    [2, ['two']],
    [3, []],
    [4, []],
    [7, []],
  ] as const)('evaluates subtitle bounds at %s', (t, keys) => {
    expect(evaluateCutscene(fixture(), t).subtitleKeys).toEqual(keys);
  });
});

const coordinate = fc.double({ min: -Number.MAX_VALUE, max: Number.MAX_VALUE, noNaN: true });
const localArb = fc.record({ right: coordinate, up: coordinate, forward: coordinate });
const timeFraction = fc.integer({ min: 0, max: 100 });
const actorFrameArb = fc.record({
  atS: timeFraction,
  position: localArb,
  headingRad: coordinate,
  action: fc.constantFrom('idle', 'walk', 'wave', 'sit'),
});
const shotArb = fc
  .record({
    durationS: fc.double({ min: 0.5, max: 20, noNaN: true }),
    cameraFrames: fc.uniqueArray(
      fc.record({ atS: timeFraction, position: localArb, lookAt: localArb }),
      { selector: (f) => f.atS, minLength: 1, maxLength: 6 },
    ),
    actors: fc.array(
      fc.record({
        kind: fc.constantFrom('rider', 'villager', 'prop'),
        frames: fc.uniqueArray(actorFrameArb, {
          selector: (f) => f.atS,
          minLength: 1,
          maxLength: 6,
        }),
      }),
      { maxLength: 4 },
    ),
  })
  .map(({ durationS, cameraFrames, actors }) => ({
    durationS,
    camera: {
      keyframes: cameraFrames
        .sort((a, b) => a.atS - b.atS)
        .map((f) => ({ ...f, atS: (f.atS / 100) * durationS })),
    },
    actors: actors.map((a, i) => ({
      id: `actor-${i}`,
      kind: a.kind,
      keyframes: a.frames
        .sort((a, b) => a.atS - b.atS)
        .map((f) => ({ ...f, atS: (f.atS / 100) * durationS })),
    })),
    subtitles: [{ key: 'random.line', fromS: 0, toS: durationS }],
  }));
const cutsceneArb = fc
  .array(shotArb, { minLength: 1, maxLength: 4 })
  .map((shots) => parseCutscene({ id: 'random-scene', shots }));

it('keeps sampled camera/actors finite and progress bounded and monotone for random valid scenes', () => {
  fc.assert(
    fc.property(
      cutsceneArb,
      fc.array(fc.double({ min: -100, max: 100, noNaN: true }), { minLength: 2, maxLength: 20 }),
      (c, times) => {
        let previous = 0;
        for (const t of [...times, 0, cutsceneDurationS(c)].sort((a, b) => a - b)) {
          const state = evaluateCutscene(c, t);
          const numbers = [
            ...Object.values(state.camera.position),
            ...Object.values(state.camera.lookAt),
            ...state.actors.flatMap((a) => [...Object.values(a.position), a.headingRad]),
          ];
          expect(numbers.every(Number.isFinite)).toBe(true);
          const progress = cutsceneProgress(c, t);
          expect(progress).toBeGreaterThanOrEqual(previous);
          expect(progress).toBeLessThanOrEqual(1);
          previous = progress;
        }
      },
    ),
    { numRuns: 150 },
  );
});
