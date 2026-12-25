import { describe, expect, it } from 'vitest';
import {
  GREETING_LINES,
  HAIL_AHEAD_M,
  HAIL_BEHIND_M,
  createReactions,
  greetingAt,
  hail,
  isWaving,
} from '../index.ts';
import type { HailInput, HailPerson, ReactionState } from '../index.ts';

const person = (id: string, x: number, y: number, over: Partial<HailPerson> = {}): HailPerson => ({
  id,
  kind: 'walker',
  x,
  y,
  ...over,
});
const at = (timeS: number, people: HailPerson[], over: Partial<HailInput> = {}): HailInput => ({
  timeS,
  rider: { x: 0, y: 0, headingRad: 0 },
  people,
  ...over,
});
/** Sounds the horn once a minute at one new person each time and counts the greetings. */
const greetings = (seed: number, kind: HailPerson['kind'] = 'walker') => {
  let state = createReactions(seed);
  const lines: number[] = [];
  for (let i = 0; i < 200; i++) {
    state = hail(state, at(i * 60, [person(`p${i}`, 5, 10, { kind })]));
    const said = greetingAt(state, i * 60 + 1);
    if (said) lines.push(said.line);
  }
  return lines;
};

describe('hail', () => {
  it('makes people near the rider wave, soon but not at once, then stop', () => {
    const before = createReactions(1);
    expect(isWaving(before, 'a', 100)).toBe(false);
    const state = hail(before, at(100, [person('a', 5, 20)]));
    expect(isWaving(state, 'a', 100)).toBe(false);
    expect(isWaving(state, 'a', 101)).toBe(true);
    expect(isWaving(state, 'a', 102.5)).toBe(true);
    expect(isWaving(state, 'a', 106)).toBe(false);
    expect(before).toEqual(createReactions(1));
  });

  it('reaches further ahead than behind, whatever way the rider faces', () => {
    expect(HAIL_AHEAD_M).toBeGreaterThan(HAIL_BEHIND_M);
    for (const headingRad of [0, Math.PI / 2, -2]) {
      const place = (id: string, aheadM: number) =>
        person(id, aheadM * Math.sin(headingRad), aheadM * Math.cos(headingRad));
      const state = hail(
        createReactions(1),
        at(
          0,
          [
            place('ahead', HAIL_AHEAD_M - 1),
            place('far', HAIL_AHEAD_M + 1),
            place('behind', 1 - HAIL_BEHIND_M),
            place('gone', -HAIL_BEHIND_M - 1),
          ],
          { rider: { x: 0, y: 0, headingRad } },
        ),
      );
      const waving = ['ahead', 'far', 'behind', 'gone'].filter((id) => isWaving(state, id, 1.5));
      expect(waving, String(headingRad)).toEqual(['ahead', 'behind']);
    }
  });

  it('does not answer from another leg of the road far to the side', () => {
    const state = hail(createReactions(1), at(0, [person('across', 45, 5)]));
    expect(isWaving(state, 'across', 1)).toBe(false);
  });

  it('does not have a crowd wave in step', () => {
    const crowd = Array.from({ length: 12 }, (_, i) => person(`c${i}`, 5, 5 + i));
    const state = hail(createReactions(3), at(0, crowd));
    const started = [0.2, 0.35, 0.5, 0.65, 0.8].map(
      (t) => crowd.filter((p) => isWaving(state, p.id, t)).length,
    );
    expect(new Set(started).size).toBeGreaterThan(2);
    expect(crowd.every((p) => isWaving(state, p.id, 1.2))).toBe(true);
  });

  it('keeps an arm up when hailed again instead of restarting', () => {
    let state = hail(createReactions(1), at(0, [person('a', 5, 5)]));
    state = hail(state, at(2, [person('a', 5, 5)]));
    for (const t of [2, 2.1, 3, 4]) expect(isWaving(state, 'a', t), String(t)).toBe(true);
    expect(isWaving(state, 'a', 8)).toBe(false);
  });

  it('forgets finished waves so a long ride does not grow the state', () => {
    let state: ReactionState = createReactions(1);
    for (let i = 0; i < 500; i++) state = hail(state, at(i * 10, [person(`p${i}`, 5, 5)]));
    expect(state.waves.length).toBeLessThanOrEqual(2);
  });
});

describe('greetingAt', () => {
  it('lets some first meetings speak, not all, with varied lines', () => {
    const lines = greetings(5);
    expect(lines.length).toBeGreaterThan(60);
    expect(lines.length).toBeLessThan(140);
    expect(new Set(lines).size).toBe(GREETING_LINES.adult);
    for (const line of lines) {
      expect(Number.isInteger(line)).toBe(true);
      expect(line).toBeGreaterThanOrEqual(0);
      expect(line).toBeLessThan(GREETING_LINES.adult);
    }
    expect(greetings(5)).toEqual(lines);
    expect(greetings(6)).not.toEqual(lines);
  });

  it('gives children their own lines', () => {
    expect(new Set(greetings(5, 'child')).size).toBe(GREETING_LINES.child);
    let state = createReactions(5);
    for (let i = 0; i < 20; i++) {
      state = hail(state, at(i * 60, [person(`p${i}`, 5, 5, { kind: 'child' })]));
      const said = greetingAt(state, i * 60 + 1);
      if (said) expect(said.pool).toBe('child');
    }
  });

  it('never greets the same person twice, and a silent person stays silent', () => {
    for (let i = 0; i < 30; i++) {
      const who = person(`p${i}`, 5, 5);
      let state = hail(createReactions(9), at(0, [who]));
      const spoke = greetingAt(state, 1) !== null;
      for (let t = 60; t < 600; t += 60) {
        state = hail(state, at(t, [who]));
        expect(greetingAt(state, t + 1), `${who.id} ${spoke}`).toBeNull();
      }
    }
  });

  it('shows one bubble at a time, long enough to read, then clears it', () => {
    const crowd = Array.from({ length: 20 }, (_, i) => person(`c${i}`, 5, 5 + i));
    let state = hail(createReactions(2), at(0, crowd));
    const said = greetingAt(state, 1);
    if (!said) throw new Error('Nobody in a crowd of 20 spoke');
    expect(crowd.map((p) => p.id)).toContain(said.id);
    state = hail(state, at(1.5, [person('late', 5, 5), ...crowd]));
    expect(greetingAt(state, 3)).toEqual(said);
    expect(greetingAt(state, 8)).toBeNull();
  });

  it('rejects a broken clock or rider', () => {
    const state = createReactions(1);
    expect(() => hail(state, at(NaN, []))).toThrow(RangeError);
    expect(() => hail(state, at(0, [], { rider: { x: NaN, y: 0, headingRad: 0 } }))).toThrow(
      RangeError,
    );
    expect(() => createReactions(0.5)).toThrow(RangeError);
  });
});
