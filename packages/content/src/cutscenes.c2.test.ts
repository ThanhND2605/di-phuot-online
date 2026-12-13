import { describe, expect, it } from 'vitest';
import { cutsceneDurationS, parseCutscene } from '@phuot/shared';
import { cutscenes } from './cutscenes';

const ranges = [
  ['nghi-chan', 6, 6],
  ['ngo-nuong', 5, 7],
  ['so-cuu', 5, 7],
  ['keo-xe', 4.5, 5.5],
  ['sua-xe', 5, 7],
  ['ngu-homestay', 6, 8],
  ['ngu-homestay-cham-soc', 6, 8],
] as const;

describe('C2 scene catalogue', () => {
  // The exact full catalogue is pinned in cutscenes.activity.test.ts since T30 added scenes.
  it('contains the seven C2 scene IDs and no duplicate IDs', () => {
    const ids = cutscenes.map(({ id }) => id);
    expect(ids).toEqual(expect.arrayContaining(ranges.map(([id]) => id)));
    expect(new Set(ids).size).toBe(ids.length);
  });
  for (const [id, min, max] of ranges) {
    it(`${id} validates, fits its duration budget and includes the rider`, () => {
      const scene = parseCutscene(cutscenes.find((scene) => scene.id === id));
      expect(cutsceneDurationS(scene)).toBeGreaterThanOrEqual(min);
      expect(cutsceneDurationS(scene)).toBeLessThanOrEqual(max);
      expect(scene.shots.some((shot) => shot.actors.some((actor) => actor.kind === 'rider'))).toBe(
        true,
      );
    });
  }
  for (const id of ['ngu-homestay', 'ngu-homestay-cham-soc']) {
    it(`${id} includes a night and care when injured`, () => {
      const scene = parseCutscene(cutscenes.find((scene) => scene.id === id));
      const nights = scene.shots.filter((shot) => shot.light === 'night');
      expect(nights.length).toBeGreaterThan(0);
      if (id === 'ngu-homestay-cham-soc') {
        expect(
          nights.some((shot) =>
            shot.actors.some((actor) => actor.kind === 'prop' && actor.look === 'first-aid-kit'),
          ),
        ).toBe(true);
      }
    });
  }
});
