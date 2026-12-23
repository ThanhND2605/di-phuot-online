import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ZodError } from 'zod';
import * as publicApi from '../index.ts';
import type { HornSignal } from '../index.ts';
import {
  HORN_RATE_LIMIT,
  HORN_RATE_WINDOW_MS,
  HORN_FULL_M,
  HORN_RANGE_M,
  HornSignalSchema,
  canHonk,
  hornGainAt,
} from './horn.ts';

const signal: HornSignal = {
  id: '22222222-2222-4222-8222-222222222222',
  userId: '11111111-1111-4111-8111-111111111111',
};

describe('horn public contract (SPEC §8.1)', () => {
  it('exports constants and runtime functions from shared', () => {
    expect(publicApi.HORN_RATE_LIMIT).toBe(HORN_RATE_LIMIT);
    expect(publicApi.HORN_RATE_WINDOW_MS).toBe(HORN_RATE_WINDOW_MS);
    expect(publicApi.HORN_FULL_M).toBe(HORN_FULL_M);
    expect(publicApi.HORN_RANGE_M).toBe(HORN_RANGE_M);
    expect(publicApi.HornSignalSchema).toBe(HornSignalSchema);
    expect(publicApi.canHonk).toBe(canHonk);
    expect(publicApi.hornGainAt).toBe(hornGainAt);
  });

  it.each([
    [HORN_RATE_LIMIT, 3],
    [HORN_RATE_WINDOW_MS, 5000],
    [HORN_FULL_M, 10],
    [HORN_RANGE_M, 150],
  ])('declares constant %s = %s', (actual, expected) => {
    expect(actual).toBe(expected);
  });
});

describe('HornSignalSchema', () => {
  it('parses exactly id and userId without mutating a frozen signal', () => {
    const input = Object.freeze({ ...signal });
    expect(HornSignalSchema.parse(input)).toEqual(signal);
    expect(input).toEqual(signal);
  });

  it.each([
    ['id', { userId: signal.userId }],
    ['userId', { id: signal.id }],
    ['extra', { ...signal, extra: true }],
    ['id', { ...signal, id: 'not-a-uuid' }],
    ['userId', { ...signal, userId: 'not-a-uuid' }],
    ['id', { ...signal, id: '' }],
    ['userId', { ...signal, userId: 42 }],
  ])('rejects malformed %s: %j with ZodError and field name', (field, input) => {
    const parse = () => HornSignalSchema.parse(input);
    expect(parse).toThrow(ZodError);
    expect(parse).toThrow(field);
  });

  it.each([null, [], 'signal'].map((input) => ({ input })))(
    'rejects non-object $input with ZodError',
    ({ input }) => {
      expect(() => HornSignalSchema.parse(input)).toThrow(ZodError);
    },
  );
});

describe('canHonk', () => {
  it.each([
    { sent: [], now: 10000, expected: true, label: 'empty history' },
    { sent: [6000, 10000], now: 10000, expected: true, label: 'two in window' },
    { sent: [6000, 7000, 10000], now: 10000, expected: false, label: 'three including now' },
    {
      sent: [5000, 6000, 7000],
      now: 10000,
      expected: true,
      label: 'exact window boundary expires',
    },
    {
      sent: [5001, 6000, 7000],
      now: 10000,
      expected: false,
      label: 'one millisecond inside counts',
    },
    { sent: [0, 1, 5000], now: 10000, expected: true, label: 'all expired' },
    {
      sent: [9000, 10000, 11000],
      now: 8000,
      expected: false,
      label: 'future receipts count after clock rollback',
    },
    {
      sent: [9000, 10000],
      now: 8000,
      expected: true,
      label: 'two future receipts still allow one horn',
    },
    { sent: [7000, 5001, 6000], now: 10000, expected: false, label: 'unsorted receipts count' },
    {
      sent: [10000, 10000, 10000],
      now: 10000,
      expected: false,
      label: 'same millisecond counts each send',
    },
  ])('$label', ({ sent, now, expected }) => {
    const input = Object.freeze([...sent]);
    expect(canHonk(input, now)).toBe(expected);
    expect(input).toEqual(sent);
  });
});

describe('hornGainAt', () => {
  it.each([
    [null, 0],
    [0, 1],
    [5, 1],
    [10, 1],
    [45, 0.75],
    [80, 0.5],
    [115, 0.25],
    [150, 0],
    [151, 0],
    [1000, 0],
  ] as const)('attenuates at %s m to %s', (distanceM, expected) => {
    expect(hornGainAt(distanceM)).toBeCloseTo(expected, 10);
  });

  it.each([-1, -0.001, NaN, Infinity, -Infinity])('rejects invalid distance %s', (distanceM) => {
    const run = () => hornGainAt(distanceM);
    expect(run).toThrow(RangeError);
    expect(run).toThrow('distanceM');
  });

  it('is finite, bounded, nonincreasing and linear between 10 and 150 m', () => {
    const distance = fc.double({ min: 0, max: 1000, noNaN: true, noDefaultInfinity: true });
    const fade = fc.double({ min: 10, max: 150, noNaN: true, noDefaultInfinity: true });
    fc.assert(
      fc.property(distance, distance, fade, (a, b, middle) => {
        const near = hornGainAt(Math.min(a, b));
        const far = hornGainAt(Math.max(a, b));
        expect(Number.isFinite(near)).toBe(true);
        expect(Number.isFinite(far)).toBe(true);
        expect(near).toBeLessThanOrEqual(1);
        expect(far).toBeGreaterThanOrEqual(0);
        expect(near).toBeGreaterThanOrEqual(far);
        expect(hornGainAt(middle)).toBeCloseTo((150 - middle) / 140, 10);
      }),
      { seed: 20261223, numRuns: 200 },
    );
  });
});
