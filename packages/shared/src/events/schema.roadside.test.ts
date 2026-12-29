import { expect, it } from 'vitest';
import { EventDefsSchema } from './schema.ts';

const stall = {
  id: 'corn',
  trigger: { kind: 'random' },
  weight: 1,
  maxPerTrip: 1,
  roadside: true,
  choices: [
    { id: 'buy', effects: [{ type: 'money', delta: -1000 }] },
    { id: 'pass', effects: [] },
  ],
};
const accepts = (event: object) => EventDefsSchema.safeParse([event]).success;

it('accepts an event that stands by the road, and events that do not say so', () => {
  expect(accepts(stall)).toBe(true);
  const { roadside, ...popUp } = stall;
  expect(roadside).toBe(true);
  expect(accepts(popUp)).toBe(true);
  expect(accepts({ ...stall, roadside: 'left' })).toBe(false);
});

it('refuses one that weather or a breakdown would start', () => {
  expect(accepts({ ...stall, trigger: { kind: 'rainStart' } })).toBe(false);
  expect(accepts({ ...stall, trigger: { kind: 'fault', fault: 'flatTyre' } })).toBe(false);
});

it('refuses one that cannot be left without a price, since riding past must cost nothing', () => {
  const pay = { id: 'pay', effects: [{ type: 'money', delta: -1000 }] };
  const wait = { id: 'wait', effects: [{ type: 'wait', minutes: 5, activity: 'idle' }] };
  expect(accepts({ ...stall, choices: [pay, wait] })).toBe(false);
  const locked = { id: 'map', requires: ['camera'], effects: [] };
  expect(accepts({ ...stall, choices: [wait, locked] })).toBe(false);
});
