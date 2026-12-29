import { describe, expect, it } from 'vitest';
import { formatNumber } from './number';

describe('formatNumber', () => {
  it('writes decimals the way each language does', () => {
    expect(formatNumber(1.5, undefined, 'vi')).toBe('1,5');
    expect(formatNumber(1.5, undefined, 'en')).toBe('1.5');
    expect(formatNumber(1234.5, undefined, 'vi')).toBe('1.234,5');
    expect(formatNumber(1234.5, undefined, 'en')).toBe('1,234.5');
  });

  it('drops the decimals of whole numbers unless a length is asked for', () => {
    expect(formatNumber(2, undefined, 'vi')).toBe('2');
    expect(formatNumber(2, 1, 'vi')).toBe('2,0');
    expect(formatNumber(0, 1, 'en')).toBe('0.0');
  });

  it('hides the rounding error of summed weights', () => {
    expect(formatNumber(0.1 + 0.2, 1, 'vi')).toBe('0,3');
    expect(formatNumber(0.1 + 0.2, undefined, 'en')).toBe('0.3');
  });
});
