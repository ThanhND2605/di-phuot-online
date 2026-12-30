import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultMotorbike, difficulties, economy } from '@phuot/content';
import type { Route } from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { RideKeyboard } from './input';
import { SimSession } from './sim-session';
import { touchDrive } from './touch-drive';

class ElementStub extends EventTarget {
  tagName = 'DIV';
  isContentEditable = false;
}
class DocumentStub extends EventTarget {
  hidden = false;
}
const STEP_S = 1 / 60;
const route: Route = {
  schemaVersion: 1,
  id: 'road',
  name: 'Road',
  lengthM: 10_000,
  attribution: ['test'],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  points: [0, 10_000].map((distM) => ({ distM, x: distM, y: 0, elevM: 0, lat: 0, lon: 0 })),
  stops: [],
};
let keyboard: RideKeyboard;
let session: SimSession;

beforeEach(() => {
  vi.stubGlobal('HTMLElement', ElementStub);
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', new DocumentStub());
  touchDrive.release();
  keyboard = new RideKeyboard();
  session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams('skipPrep=1&weather=clear&seed=1'),
    { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 },
    {
      economy,
      haGiangPois: {
        schemaVersion: 1,
        routeId: route.id,
        generatedAt: route.generatedAt,
        attribution: ['test'],
        pois: [],
      },
    },
    route,
    { write: () => true },
  );
});
afterEach(() => {
  keyboard.dispose();
  touchDrive.release();
  useGameStore.setState(null, true);
  vi.unstubAllGlobals();
});

/** One frame of the ride with the real pedals; the speed is given, as physics is not the point. */
function frame(speedMps: number) {
  const input = session.steering(keyboard.update(STEP_S));
  const before = session.rideState;
  session.commit(before, { ...before, speedMps }, STEP_S, 0, input.brake);
  const shown = useGameStore.getState();
  if (!shown) throw new Error('SimSession did not publish a snapshot');
  return shown.atRest;
}

it('clears the screen with the first frame of gas', () => {
  expect(frame(0)).toBe(true);
  touchDrive.pressPedal(1, 'throttle');
  expect(frame(0)).toBe(false);
});

it('brings everything back a second after the bike stands, though the gas closes slowly', () => {
  touchDrive.pressPedal(1, 'throttle');
  for (let i = 0; i < 60; i += 1) expect(frame(8)).toBe(false);
  touchDrive.lift(1);
  expect(frame(8)).toBe(false);
  for (let i = 0; i < 60; i += 1) frame(0);
  // The premise: the pedal itself is still not at zero.
  expect(keyboard.input.throttle).toBeGreaterThan(0);
  expect(frame(0)).toBe(true);
});
