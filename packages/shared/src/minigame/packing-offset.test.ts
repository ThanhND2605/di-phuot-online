import { describe, expect, it } from 'vitest';
import {
  createPacking,
  dropPacking,
  movePacking,
  packingImbalance,
  packingOffset,
} from './packing.ts';
import type { QuestCargo } from '../quest/types.ts';

const small = (id: string, weightKg: number): QuestCargo => ({
  id,
  size: 'small',
  volumeL: 1,
  weightKg,
});

function placeAt(cargo: QuestCargo[], columns: number[]) {
  let state = createPacking({ easy: false, cargo });
  for (const column of columns) {
    for (let step = 0; step < column; step++) state = movePacking(state, 1, 0);
    state = dropPacking(state, 0);
  }
  return state;
}

describe('packingOffset', () => {
  it('is null before anything is placed', () => {
    expect(packingOffset(createPacking({ easy: false, cargo: [small('a', 1)] }))).toBeNull();
  });

  it('is negative when the rack is heavier on the left', () => {
    // Một món 1 cột ở cột 0 có tâm 0.5, cách giữa (2) là -1.5.
    expect(packingOffset(placeAt([small('a', 3), small('b', 1)], [0, 3]))).toBeCloseTo(-0.75);
  });

  it('is positive when the rack is heavier on the right', () => {
    expect(packingOffset(placeAt([small('a', 1), small('b', 3)], [0, 3]))).toBeCloseTo(0.75);
  });

  it('is zero for a mirrored pair of equal weights', () => {
    expect(packingOffset(placeAt([small('a', 2), small('b', 2)], [0, 3]))).toBeCloseTo(0);
  });

  it('has the magnitude of packingImbalance whichever side is heavy', () => {
    for (const cargo of [
      [small('a', 3), small('b', 1)],
      [small('a', 1), small('b', 3)],
    ]) {
      const state = placeAt(cargo, [0, 3]);
      expect(packingImbalance(state)).toBe(Math.abs(packingOffset(state)!));
    }
  });
});
