import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { ActorSchema, parseCutscene } from './schema.ts';
import { RideSnapshotSchema } from '../group/sync.ts';

const position = { right: 0, up: 0, forward: 0 };
const shot = {
  durationS: 3,
  camera: { keyframes: [{ atS: 0, position, lookAt: position }] },
  actors: [],
  subtitles: [],
};
const snapshot = {
  userId: '11111111-1111-4111-8111-111111111111',
  seq: 0,
  distM: 100,
  lateralM: 0,
  speedMps: 0,
  leanRad: 0,
};

describe('T30 cutscene and snapshot vocabulary', () => {
  it.each(['eating', 'repairing', 'sleeping', 'first-aid', 'rescue', 'refueling', 'resting'])(
    'accepts cutscene groupActivity %s',
    (groupActivity) => {
      const scene = { id: 'activity-test', groupActivity, shots: [shot] };
      expect(parseCutscene(scene)).toEqual(scene);
    },
  );

  it('rejects an unknown cutscene groupActivity with ZodError', () => {
    expect(() =>
      parseCutscene({ id: 'activity-test', groupActivity: 'swimming', shots: [shot] }),
    ).toThrow(ZodError);
  });

  it.each([
    'corn-grill',
    'corn-cob',
    'first-aid-kit',
    'tow-cart',
    'toolbox',
    'bike',
    'sleeping-mat',
    'lantern',
    'house-front',
    'fuel-pump',
    'cafe-table',
    'stool',
    'noodle-bowl',
    'thang-co-pot',
    'porridge-bowl',
    'tea-set',
  ])('accepts prop look %s', (look) => {
    const actor = {
      id: 'prop',
      kind: 'prop',
      look,
      keyframes: [{ atS: 0, position, headingRad: 0, action: 'idle' }],
    };
    expect(ActorSchema.parse(actor)).toEqual(actor);
  });

  it('rejects an unknown prop look with the expected diagnostic', () => {
    expect(() =>
      ActorSchema.parse({
        id: 'prop',
        kind: 'prop',
        look: 'unknown-prop',
        keyframes: [{ atS: 0, position, headingRad: 0, action: 'idle' }],
      }),
    ).toThrow('Unknown prop look');
  });

  it.each(['refueling', 'resting'])('accepts snapshot activity %s', (activity) => {
    const value = { ...snapshot, activity };
    expect(RideSnapshotSchema.parse(value)).toEqual(value);
  });

  it('rejects an unknown snapshot activity with ZodError', () => {
    expect(() => RideSnapshotSchema.parse({ ...snapshot, activity: 'swimming' })).toThrow(ZodError);
  });
});
