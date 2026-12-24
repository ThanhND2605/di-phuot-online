import { describe, expect, it } from 'vitest';
import { throwConThrows, weavePatterns } from '@phuot/shared';
import { roundSeed } from './seed';

const game = (round: number, seed = 1234) => ({
  session: { seed, state: { clockMin: 421.7 } },
  menu: { id: 'du-gia' },
  round,
});

describe('roundSeed', () => {
  it('is stable for the same round, so a group sees the same puzzle', () => {
    expect(roundSeed(game(3))).toBe(roundSeed(game(3)));
  });

  it('changes with the round although the clock, trip and place are the same', () => {
    const seeds = [1, 2, 3, 4].map((round) => roundSeed(game(round)));
    expect(new Set(seeds).size).toBe(4);
  });

  it('gives the next round a different weave pattern and different throws', () => {
    for (const seed of [1234, 99, 20240601]) {
      expect(weavePatterns(roundSeed(game(2, seed)))).not.toEqual(
        weavePatterns(roundSeed(game(1, seed))),
      );
      expect(throwConThrows(roundSeed(game(2, seed)))).not.toEqual(
        throwConThrows(roundSeed(game(1, seed))),
      );
    }
  });
});
