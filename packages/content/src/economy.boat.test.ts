import { describe, expect, it } from 'vitest';
import { economy } from './economy.ts';

describe('Nho Que boat fare', () => {
  it('is 150,000 VND', () => {
    expect(economy.nhoQueBoatVnd).toBe(150_000);
  });
});
