import { describe, expect, it } from 'vitest';
import { cutscenes } from './cutscenes.ts';
import { parseCutscene } from '@phuot/shared';

describe('cutscene group activities', () => {
  it('classifies every scene with exactly the expected group activity', () => {
    const expected = new Map([
      ['ngo-nuong', 'eating'],
      ['sua-xe', 'repairing'],
      ['ngu-homestay', 'sleeping'],
      ['ngu-homestay-cham-soc', 'sleeping'],
      ['so-cuu', 'first-aid'],
      ['keo-xe', 'rescue'],
      ['nghi-chan', 'resting'],
      ['do-xang', 'refueling'],
      ['an-com-pho', 'eating'],
      ['an-thang-co', 'eating'],
      ['an-chao-au-tau', 'eating'],
      ['uong-tra', 'eating'],
    ]);

    expect(cutscenes.map((scene) => scene.id).sort()).toEqual([...expected.keys()].sort());
    for (const scene of cutscenes) {
      expect(parseCutscene(scene)).toEqual(scene);
      expect(scene.groupActivity).toBe(expected.get(scene.id));
      expected.delete(scene.id);
    }
    expect(expected.size).toBe(0);
  });
});
