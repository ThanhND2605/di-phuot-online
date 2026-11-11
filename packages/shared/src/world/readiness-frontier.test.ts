import { expect, it } from 'vitest';
import { ReadinessFrontier } from './readiness-frontier.ts';

it('retains a blocked lookahead across shorter frames until the terrain arrives', () => {
  const frontier = new ReadinessFrontier();
  const distance = 1000;
  expect(frontier.require(distance + 300 * 0.1)).toBe(1030);
  frontier.resolve(false);
  for (const dt of [0.017, 0.05, 0, 0.022]) {
    expect(frontier.require(distance + 300 * dt)).toBe(1030);
    frontier.resolve(false);
  }
  frontier.resolve(true);
  expect(frontier.require(distance + 300 * 0.02)).toBe(1006);
});

it('expands a waiting footprint if the next proposed step grows', () => {
  const frontier = new ReadinessFrontier();
  expect(frontier.require(10)).toBe(10);
  frontier.resolve(false);
  expect(frontier.require(20)).toBe(20);
  frontier.resolve(false);
  expect(frontier.require(15)).toBe(20);
});

it('freezes movement across variable frames while a boundary is unavailable, then resumes', () => {
  const frontier = new ReadinessFrontier();
  let distance = 1000;
  const speed = 300;
  const boundary = 1020;
  let loaded = false;
  const step = (dt: number) => {
    const proposed = distance + speed * dt;
    const required = frontier.require(proposed);
    const ready = required < boundary || loaded;
    frontier.resolve(ready);
    if (ready) distance = proposed;
    return ready;
  };
  expect(step(0.1)).toBe(false);
  for (const dt of [0.017, 0.05, 0, 0.022, 0.1]) {
    expect(step(dt)).toBe(false);
    expect(distance).toBe(1000);
  }
  loaded = true;
  expect(step(0.02)).toBe(true);
  expect(distance).toBe(1006);
});
