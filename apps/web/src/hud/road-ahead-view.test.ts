import { describe, expect, it } from 'vitest';
import { clearLabels, signDistance, stripShape, STRIP_WIDTH } from './road-ahead-view';

describe('the distance on the sign', () => {
  it.each([
    [17_240, '17,2 km', '17.2 km'],
    [4_000, '4,0 km', '4.0 km'],
    [1_049, '1,0 km', '1.0 km'],
    [996, '1,0 km', '1.0 km'],
    [994, '990 m', '990 m'],
    [47, '50 m', '50 m'],
    [2, '10 m', '10 m'],
    [0, '10 m', '10 m'],
  ])('%s m', (distM, vi, en) => {
    expect(signDistance(distM, 'vi')).toBe(vi);
    expect(signDistance(distM, 'en')).toBe(en);
  });
});

describe('the heights', () => {
  it('fills the room between the lowest and the highest place', () => {
    const shape = stripShape((count) =>
      Array.from({ length: count }, (_, i) => 200 + (800 * i) / (count - 1)),
    );
    expect(shape.yAt(0)).toBeCloseTo(28);
    expect(shape.yAt(1)).toBeCloseTo(5);
    expect(shape.yAt(0.5)).toBeCloseTo(16.5);
    expect(shape.line.startsWith('M0.0 28.0L')).toBe(true);
    expect(shape.line.endsWith(`L${STRIP_WIDTH.toFixed(1)} 5.0`)).toBe(true);
    expect(shape.land).toBe(`${shape.line}V40H0Z`);
  });

  it('draws a flat road flat', () => {
    const flat = stripShape((count) => Array.from({ length: count }, () => 650));
    expect(flat.yAt(0.3)).toBe(28);
    const nearly = stripShape((count) => Array.from({ length: count }, (_, i) => 650 + (i % 2)));
    expect(nearly.yAt(1 / 120)).toBeGreaterThan(27);
  });

  it('stays on the line for a place outside it', () => {
    const shape = stripShape((count) => Array.from({ length: count }, (_, i) => i));
    expect(shape.yAt(-1)).toBe(shape.yAt(0));
    expect(shape.yAt(2)).toBe(shape.yAt(1));
  });
});

describe('the names under the strip', () => {
  const label = (at: number, width = 60) => ({ at, width });

  it('keeps all three where there is room, inside the strip', () => {
    expect(clearLabels([label(0), label(0.5), label(1)], 360)).toEqual([0, 150, 300]);
  });

  it('gives up a neighbour, never the next place', () => {
    expect(clearLabels([label(0), label(0.1), label(1)], 360)).toEqual([undefined, 6, 300]);
    expect(clearLabels([label(0), label(0.95), label(1)], 360)).toEqual([0, 300, undefined]);
  });

  it('keeps the place behind rather than the one after the next', () => {
    expect(clearLabels([label(0, 90), label(0.5, 90), label(1, 90)], 200)).toEqual([
      undefined,
      55,
      undefined,
    ]);
    expect(clearLabels([label(0, 40), label(0.4, 40), label(0.6, 40)], 100)).toEqual([
      undefined,
      20,
      undefined,
    ]);
    expect(clearLabels([label(0, 40), label(1, 40)], 100)).toEqual([0, 60]);
  });

  it('copes with a road that starts without a place, and with none at all', () => {
    expect(clearLabels([label(1)], 300)).toEqual([240]);
    expect(clearLabels([label(0)], 300)).toEqual([0]);
    expect(clearLabels([], 300)).toEqual([]);
  });
});
