import { describe, expect, it } from 'vitest';
import { ActorSchema, parseCutscene, ShotSchema } from './schema.ts';

const position = { right: 0, up: 0, forward: 0 };
const keyframes = [{ atS: 0, position, headingRad: 0, action: 'idle' }];
const shot = {
  durationS: 3,
  camera: { keyframes: [{ atS: 0, position, lookAt: position }] },
  actors: [],
  subtitles: [],
};

describe('C2 cutscene toolkit schema', () => {
  it.each(['day', 'night', 'dawn'])('accepts %s lighting', (light) => {
    expect(ShotSchema.parse({ ...shot, light }).light).toBe(light);
  });
  it('rejects unknown lighting and interprets omission as daylight without changing old data', () => {
    expect(ShotSchema.safeParse({ ...shot, light: 'midnight' }).success).toBe(false);
    const parsed = ShotSchema.parse(shot);
    expect(parsed.light ?? 'day').toBe('day');
    expect(parsed).toEqual(shot);
  });
  it.each(['sleeping-mat', 'lantern', 'house-front'])('accepts the %s prop', (look) => {
    expect(ActorSchema.parse({ id: 'prop', kind: 'prop', look, keyframes }).look).toBe(look);
  });
  it('still rejects unknown props', () => {
    expect(
      ActorSchema.safeParse({ id: 'prop', kind: 'prop', look: 'unknown', keyframes }).success,
    ).toBe(false);
  });
  it('accepts a minimal legacy nghi-chan scene with mounted rider, bike and waving neighbour', () => {
    const scene = {
      id: 'nghi-chan',
      shots: [
        {
          ...shot,
          actors: [
            { id: 'player', kind: 'rider', keyframes: [{ ...keyframes[0], action: 'sit' }] },
            { id: 'bike', kind: 'prop', look: 'bike', keyframes },
            {
              id: 'neighbour',
              kind: 'villager',
              look: 'indigo',
              keyframes: [{ ...keyframes[0], action: 'wave' }],
            },
          ],
        },
      ],
    };
    expect(parseCutscene(scene)).toEqual(scene);
  });
});
