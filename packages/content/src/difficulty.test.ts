import { parseDifficultyParams } from '@phuot/shared';
import { describe, expect, it } from 'vitest';

import { difficulties } from './index.ts';

// Bảng kỳ vọng chép độc lập từ docs/sim-design.md để phát hiện sai dữ liệu.
const fields = [
  'fuelMul',
  'staminaMul',
  'hungerMul',
  'wearMul',
  'failureMul',
  'fuelCanRunOut',
  'failuresEnabled',
  'fastTravel',
  'startMoneyVnd',
] as const;
const expectedRows = [
  { id: 'relaxed', values: [0.8, 0.5, 0.6, 0.5, 0, false, false, true, 3_000_000] },
  { id: 'phuot', values: [1, 1, 1, 1, 1, true, true, true, 2_000_000] },
  { id: 'real', values: [1.25, 1.3, 1.2, 1.5, 2, true, true, false, 1_500_000] },
] as const;

describe('difficulties', () => {
  it('exports exactly the three difficulty IDs', () => {
    expect(Object.keys(difficulties).sort()).toEqual(['phuot', 'real', 'relaxed']);
  });

  it.each(expectedRows)('parses $id and matches its key', ({ id }) => {
    const difficulty = difficulties[id];
    if (difficulty === undefined) throw new Error(`Missing difficulty: ${id}`);
    expect(parseDifficultyParams(difficulty)).toEqual(difficulty);
    expect(difficulty.id).toBe(id);
  });

  it.each(expectedRows)('matches every documented value for $id', ({ id, values }) => {
    const difficulty = difficulties[id];
    if (difficulty === undefined) throw new Error(`Missing difficulty: ${id}`);
    expect(fields.map((field) => difficulty[field])).toEqual(values);
  });

  it.each(['fuelMul', 'staminaMul', 'hungerMul', 'wearMul', 'failureMul'] as const)(
    'increases %s with difficulty',
    (field) => {
      expect(difficulties.relaxed[field]).toBeLessThanOrEqual(difficulties.phuot[field]);
      expect(difficulties.phuot[field]).toBeLessThanOrEqual(difficulties.real[field]);
    },
  );

  it('decreases the starting budget with difficulty', () => {
    expect(difficulties.relaxed.startMoneyVnd).toBeGreaterThan(difficulties.phuot.startMoneyVnd);
    expect(difficulties.phuot.startMoneyVnd).toBeGreaterThan(difficulties.real.startMoneyVnd);
  });

  it('disables running out of fuel and failures for relaxed, and fast travel for real', () => {
    expect(difficulties.relaxed.fuelCanRunOut).toBe(false);
    expect(difficulties.relaxed.failuresEnabled).toBe(false);
    expect(difficulties.real.fastTravel).toBe(false);
  });
});
