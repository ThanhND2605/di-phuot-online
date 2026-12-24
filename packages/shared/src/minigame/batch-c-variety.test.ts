import { describe, expect, it } from 'vitest';
import { boatGates } from './boat.ts';
import { advanceHerd, createHerd, herdHornReady, honkHerd } from './herd.ts';

const seeds = Array.from({ length: 200 }, (_, index) => index * 7919);

describe('boat gates vary', () => {
  it('uses both sides, repeats a side at times and spreads over the whole range', () => {
    const rounds = seeds.map((seed) => boatGates(seed).map((gate) => gate.gapX));
    const gaps = rounds.flat();
    const pairs = rounds.flatMap((round) => round.slice(1).map((gap, i) => gap * round[i]! > 0));
    const share = (flags: readonly boolean[]) => flags.filter(Boolean).length / flags.length;
    expect(share(gaps.map((gap) => gap > 0))).toBeGreaterThan(0.4);
    expect(share(gaps.map((gap) => gap > 0))).toBeLessThan(0.6);
    // Tung đồng xu với luật "không quá hai lần" cho khoảng 1/3 cặp cùng bên.
    expect(share(pairs)).toBeGreaterThan(0.25);
    expect(share(pairs)).toBeLessThan(0.45);
    expect(Math.max(...gaps.map(Math.abs))).toBeGreaterThan(3.7);
    expect(Math.min(...gaps.map(Math.abs))).toBeLessThan(1.9);
  });

  it('opens on either side', () => {
    const first = seeds.map((seed) => Math.sign(boatGates(seed)[0]!.gapX));
    expect(new Set(first)).toEqual(new Set([-1, 1]));
  });
});

describe('herd details', () => {
  it('lets goats wander both ways at up to half a metre per second', () => {
    const drifts = seeds.flatMap((seed) =>
      createHerd({ easy: false, seed }).goats.map((goat) => goat.driftMps),
    );
    expect(Math.max(...drifts)).toBeGreaterThan(0.45);
    expect(Math.min(...drifts)).toBeLessThan(-0.45);
  });

  it('counts the horn cooldown from the last honk, not from the start', () => {
    const honked = honkHerd(createHerd({ easy: false, seed: 1 }), 1000);
    expect(honked.lastHornMs).toBe(1000);
    expect(herdHornReady(advanceHerd(honked, 1450))).toBe(false);
    expect(honkHerd(honked, 1450).lastHornMs).toBe(1000);
    expect(herdHornReady(advanceHerd(honked, 1500))).toBe(true);
    expect(honkHerd(honked, 1500).lastHornMs).toBe(1500);
  });

  it('counts a goat the moment it reaches the far side', () => {
    const herd = createHerd({ easy: false, seed: 1 });
    const [first, ...rest] = herd.goats;
    const arriving = { ...first!, y: 9.9, mode: 'run' as const, untilMs: 1600 };
    const next = advanceHerd({ ...herd, goats: [arriving, ...rest] }, 50);
    expect(next.goats[0]).toMatchObject({ y: 10, mode: 'across' });
  });
});
