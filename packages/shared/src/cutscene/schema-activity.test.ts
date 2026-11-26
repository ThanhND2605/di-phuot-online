import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { parseCutscene, type CutsceneGroupActivity } from './schema.ts';

const fixture = {
  id: 'group-scene',
  shots: [
    {
      durationS: 1,
      camera: {
        keyframes: [
          {
            atS: 0,
            position: { right: 0, up: 1, forward: 0 },
            lookAt: { right: 0, up: 0, forward: 1 },
          },
        ],
      },
      actors: [],
      subtitles: [],
    },
  ],
};
describe('E5 cutscene group activity schema', () => {
  it.each(['eating', 'repairing', 'sleeping', 'first-aid', 'rescue'] as const)(
    'parses groupActivity %s',
    (groupActivity: CutsceneGroupActivity) => {
      const value = { ...fixture, groupActivity };
      expect(parseCutscene(value)).toEqual(value);
    },
  );
  it('keeps legacy scenes without groupActivity valid', () => {
    expect(parseCutscene(fixture)).toEqual(fixture);
    expect(parseCutscene(fixture)).not.toHaveProperty('groupActivity');
  });
  it('rejects unknown flying activity', () => {
    expect(() => parseCutscene({ ...fixture, groupActivity: 'flying' })).toThrow(ZodError);
  });
});
