import { describe, expect, it } from 'vitest';
import { DifficultyParamsSchema, parseDifficultyParams } from './types.ts';

const validParams = {
  id: 'phuot',
  fuelMul: 1,
  staminaMul: 1,
  hungerMul: 1,
  wearMul: 1,
  failureMul: 1,
  fuelCanRunOut: true,
  failuresEnabled: true,
  fastTravel: true,
  startMoneyVnd: 2_000_000,
} as const;

describe('DifficultyParamsSchema', () => {
  it('accepts valid difficulty parameters', () => {
    const parsed = DifficultyParamsSchema.safeParse(validParams);
    if (parsed.success === false) throw parsed.error;
    expect(parseDifficultyParams(validParams)).toEqual(validParams);
  });

  it.each([
    [
      'negative fuel multiplier',
      { ...validParams, fuelMul: -0.1 },
      /fuelMul: Too small: expected number to be >=0/,
    ],
    [
      'NaN multiplier',
      { ...validParams, staminaMul: Number.NaN },
      /staminaMul: Invalid input: expected number, received NaN/,
    ],
    [
      'infinite multiplier',
      { ...validParams, failureMul: Number.POSITIVE_INFINITY },
      /failureMul: Invalid input: expected number, received Infinity/,
    ],
    [
      'fractional starting money',
      { ...validParams, startMoneyVnd: 1.5 },
      /startMoneyVnd: Invalid input: expected int, received number/,
    ],
    [
      'negative starting money',
      { ...validParams, startMoneyVnd: -1 },
      /startMoneyVnd: Too small: expected number to be >=0/,
    ],
    ['unknown difficulty id', { ...validParams, id: 'extreme' }, /id: Invalid option/],
  ])('rejects %s with a useful error', (_description, input, message) => {
    expect(() => parseDifficultyParams(input)).toThrow(message);
  });

  it('reports a useful error for a value that is not an object', () => {
    expect(() => parseDifficultyParams(null)).toThrow(/input: Invalid input/);
  });
});
