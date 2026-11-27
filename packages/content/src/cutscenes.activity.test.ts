import { describe, expect, it } from 'vitest';
import { cutscenes } from './cutscenes.ts';
import { parseCutscene } from '@phuot/shared';

describe('cutscene group activities', () => {
  it('marks activity scenes and leaves the rest stop unclassified', () => {
    const expected = new Map([
      ['ngo-nuong', 'eating'],
      ['sua-xe', 'repairing'],
      ['ngu-homestay', 'sleeping'],
      ['ngu-homestay-cham-soc', 'sleeping'],
      ['so-cuu', 'first-aid'],
      ['keo-xe', 'rescue'],
    ]);

    for (const scene of cutscenes) {
      expect(parseCutscene(scene)).toEqual(scene);
      if (scene.id === 'nghi-chan') {
        expect(scene).not.toHaveProperty('groupActivity');
      } else {
        expect(scene.groupActivity).toBe(expected.get(scene.id));
        expected.delete(scene.id);
      }
    }
    expect(expected.size).toBe(0);
  });
});
