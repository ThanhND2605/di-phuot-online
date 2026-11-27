import { describe, expect, it } from 'vitest';
import { cutsceneDurationS, evaluateCutscene, parseCutscene } from '@phuot/shared';

import { cutscenes } from './index.ts';

describe('cutscenes', () => {
  it('loads the six-second rest stop', () => {
    const c = cutscenes.find(({ id }) => id === 'nghi-chan');
    if (!c) throw new Error('nghi-chan cutscene is missing');
    const parsed = parseCutscene(c);
    expect(parsed.shots).toHaveLength(2);
    expect(cutsceneDurationS(parsed)).toBe(6);
    expect(evaluateCutscene(parsed, 3).subtitleKeys).toEqual(['cutscene.restStop.line1']);
    expect(evaluateCutscene(parsed, 3).actors.map(({ action }) => action)).toEqual([
      'sit',
      'idle',
      'wave',
    ]);
  });
});
