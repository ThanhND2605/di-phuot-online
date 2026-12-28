import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultMotorbike, difficulties, economy } from '@phuot/content';
import type { Route } from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { RideKeyboard } from './input';
import { SimSession } from './sim-session';
import { touchDrive } from './touch-drive';

// Acceptance tests for T39 3.1, written before the code. Buttons (3.2) will call touchDrive;
// the ride only ever reads RideKeyboard, which mixes keys and fingers.

class ElementStub extends EventTarget {
  tagName = 'DIV';
  isContentEditable = false;
}
class DocumentStub extends EventTarget {
  hidden = false;
}
let page: DocumentStub;
let keyboard: RideKeyboard;

function key(code: string, up = false) {
  const event = new Event(up ? 'keyup' : 'keydown', { cancelable: true });
  Object.defineProperties(event, {
    code: { value: code },
    repeat: { value: false },
    target: { value: window },
  });
  window.dispatchEvent(event);
}
/** Long enough for the smoothing to settle. */
const settled = () => ({ ...keyboard.update(10) });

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
function ride() {
  return new SimSession(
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
}

beforeEach(() => {
  page = new DocumentStub();
  vi.stubGlobal('HTMLElement', ElementStub);
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', page);
  touchDrive.release();
  keyboard = new RideKeyboard();
});
afterEach(() => {
  keyboard.dispose();
  touchDrive.release();
  useGameStore.setState(null, true);
  vi.unstubAllGlobals();
});

describe('fingers', () => {
  it('is exactly at rest before any touch', () => {
    expect(touchDrive.read()).toEqual({ throttle: 0, brake: 0, steer: 0 });
  });

  it('holds a pedal only while its finger is down', () => {
    touchDrive.pressPedal(1, 'throttle');
    expect(touchDrive.read()).toEqual({ throttle: 1, brake: 0, steer: 0 });
    touchDrive.lift(1);
    expect(touchDrive.read()).toEqual({ throttle: 0, brake: 0, steer: 0 });
  });

  it('uses gas and steering with two fingers, and lifting one keeps the other', () => {
    touchDrive.pressPedal(1, 'throttle');
    touchDrive.grabSteer(2, 1);
    expect(touchDrive.read()).toEqual({ throttle: 1, brake: 0, steer: 1 });
    touchDrive.lift(1);
    expect(touchDrive.read()).toEqual({ throttle: 0, brake: 0, steer: 1 });
    touchDrive.lift(2);
    expect(touchDrive.read()).toEqual({ throttle: 0, brake: 0, steer: 0 });
  });

  it('keeps the gas when one of two fingers on it is lifted', () => {
    touchDrive.pressPedal(1, 'throttle');
    touchDrive.pressPedal(2, 'throttle');
    touchDrive.lift(1);
    expect(touchDrive.read().throttle).toBe(1);
  });

  it('gives one finger one control: sliding from gas to brake moves it', () => {
    touchDrive.pressPedal(1, 'throttle');
    touchDrive.pressPedal(1, 'brake');
    expect(touchDrive.read()).toEqual({ throttle: 0, brake: 1, steer: 0 });
    touchDrive.lift(1);
    expect(touchDrive.read().brake).toBe(0);
  });

  it('lets the last finger on the steering pad win and falls back to the one still down', () => {
    touchDrive.grabSteer(1, -1);
    touchDrive.grabSteer(2, 1);
    expect(touchDrive.read().steer).toBe(1);
    touchDrive.lift(2);
    expect(touchDrive.read().steer).toBe(-1);
  });

  it('ignores moves and lifts of fingers it does not know', () => {
    touchDrive.pressPedal(1, 'throttle');
    touchDrive.moveSteer(9, 1);
    touchDrive.moveSteer(1, 1);
    touchDrive.lift(9);
    expect(touchDrive.read()).toEqual({ throttle: 1, brake: 0, steer: 0 });
  });

  it('steers in proportion, with a dead middle and a hard limit', () => {
    touchDrive.grabSteer(1, 0.05);
    expect(touchDrive.read().steer).toBe(0);
    touchDrive.moveSteer(1, -0.05);
    expect(Object.is(touchDrive.read().steer, 0)).toBe(true);
    touchDrive.moveSteer(1, 0.5);
    const half = touchDrive.read().steer;
    expect(half).toBeGreaterThan(0.3);
    expect(half).toBeLessThan(0.7);
    touchDrive.moveSteer(1, -0.5);
    expect(touchDrive.read().steer).toBeCloseTo(-half, 10);
    touchDrive.moveSteer(1, 7);
    expect(touchDrive.read().steer).toBe(1);
    touchDrive.moveSteer(1, -7);
    expect(touchDrive.read().steer).toBe(-1);
    touchDrive.moveSteer(1, Number.NaN);
    expect(touchDrive.read().steer).toBe(0);
  });

  it('never steers less when the finger goes further, without a jump at the dead middle', () => {
    let before = -1;
    touchDrive.grabSteer(1, -1);
    for (let step = -100; step <= 100; step++) {
      touchDrive.moveSteer(1, step / 100);
      const after = touchDrive.read().steer;
      expect(after).toBeGreaterThanOrEqual(before);
      expect(after - before).toBeLessThan(0.03);
      before = after;
    }
    expect(before).toBe(1);
  });
});

describe('fingers together with keys', () => {
  it('reaches the ride through the same smoothing as the keys', () => {
    touchDrive.pressPedal(1, 'throttle');
    const first = keyboard.update(0.05).throttle;
    key('KeyW');
    touchDrive.lift(1);
    keyboard.input.throttle = 0;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(1);
    expect(keyboard.update(0.05).throttle).toBeCloseTo(first, 10);
  });

  it('does not add up: key and finger on the gas are still one full gas', () => {
    key('KeyW');
    touchDrive.pressPedal(1, 'throttle');
    expect(settled().throttle).toBeCloseTo(1, 6);
    key('KeyW', true);
    expect(settled().throttle).toBeCloseTo(1, 6);
    touchDrive.lift(1);
    expect(settled().throttle).toBeCloseTo(0, 6);
  });

  it('brakes with a finger while the gas key is held', () => {
    key('KeyW');
    touchDrive.pressPedal(1, 'brake');
    const input = settled();
    expect(input.throttle).toBeCloseTo(1, 6);
    expect(input.brake).toBeCloseTo(1, 6);
  });

  it('sums steering, cancels opposite sides and never passes the limit', () => {
    key('KeyD');
    touchDrive.grabSteer(1, 1);
    expect(settled().steer).toBeCloseTo(1, 6);
    touchDrive.moveSteer(1, -1);
    expect(settled().steer).toBeCloseTo(0, 6);
    key('KeyD', true);
    expect(settled().steer).toBeCloseTo(-1, 6);
  });
});

describe('never leaves the gas stuck', () => {
  const holdAll = () => {
    touchDrive.pressPedal(1, 'throttle');
    touchDrive.pressPedal(2, 'brake');
    touchDrive.grabSteer(3, 1);
  };
  const rest = { throttle: 0, brake: 0, steer: 0 };

  it.each([
    ['the window loses focus (a call comes in)', () => window.dispatchEvent(new Event('blur'))],
    [
      'the tab is hidden',
      () => {
        page.hidden = true;
        page.dispatchEvent(new Event('visibilitychange'));
      },
    ],
    ['the game releases the controls', () => keyboard.release()],
    ['the ride is closed', () => keyboard.dispose()],
  ])('lets go of everything when %s', (_name, happen) => {
    holdAll();
    keyboard.update(10);
    happen();
    expect(touchDrive.read()).toEqual(rest);
    expect(keyboard.input).toEqual(rest);
    expect(keyboard.update(0.05)).toEqual(rest);
  });

  it('needs a new press after that: a finger still on the glass changes nothing by moving', () => {
    holdAll();
    window.dispatchEvent(new Event('blur'));
    touchDrive.moveSteer(3, -1);
    expect(touchDrive.read()).toEqual(rest);
    touchDrive.lift(1);
    touchDrive.pressPedal(1, 'throttle');
    expect(touchDrive.read()).toEqual({ ...rest, throttle: 1 });
  });

  it('ignores presses while the game is paused, also after it goes on', () => {
    const session = ride();
    session.toggleBackpack();
    expect(session.paused).toBe(true);
    holdAll();
    expect(touchDrive.read()).toEqual(rest);
    session.toggleBackpack();
    expect(session.paused).toBe(false);
    touchDrive.moveSteer(3, 1);
    expect(settled()).toEqual(rest);
  });

  it('forgets fingers that were down when a pause began', () => {
    const session = ride();
    holdAll();
    session.toggleBackpack();
    keyboard.release(); // What the world does on every paused frame.
    session.toggleBackpack();
    expect(settled()).toEqual(rest);
  });
});

describe('autopilot', () => {
  it.each(['throttle', 'brake'] as const)('is stopped by a finger on the %s', (pedal) => {
    const session = ride();
    session.toggleAutopilot();
    expect(session.autopilotOn).toBe(true);
    keyboard.update(0.05);
    expect(session.autopilotOn).toBe(true);
    touchDrive.pressPedal(1, pedal);
    keyboard.update(0.05);
    expect(session.autopilotOn).toBe(false);
    expect(session.autopilotOffReason).toBe('pedal');
  });

  it('keeps going while a finger steers, and hears when the steering is let go', () => {
    const session = ride();
    const heard = vi.spyOn(session, 'setAutopilotKeys');
    session.toggleAutopilot();
    touchDrive.grabSteer(1, -1);
    keyboard.update(0.05);
    expect(heard).toHaveBeenLastCalledWith(-1, false);
    expect(session.autopilotOn).toBe(true);
    touchDrive.lift(1);
    keyboard.update(0.05);
    // The raw value, not the smoothed tail: the autopilot takes the new lane right away.
    expect(heard).toHaveBeenLastCalledWith(0, false);
    expect(session.autopilotOn).toBe(true);
  });

  it('still hears keys exactly as before when no finger is down', () => {
    const session = ride();
    const heard = vi.spyOn(session, 'setAutopilotKeys');
    key('KeyA');
    expect(heard).toHaveBeenLastCalledWith(-1, false);
    key('KeyW');
    expect(heard).toHaveBeenLastCalledWith(-1, true);
    key('KeyA', true);
    key('KeyW', true);
    expect(heard).toHaveBeenLastCalledWith(0, false);
  });
});
