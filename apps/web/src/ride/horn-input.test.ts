import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hornKeyAllowed, hornRideEnabled } from './horn-input';
import { RideKeyboard } from './input';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';
import { defaultMotorbike, difficulties, economy } from '@phuot/content';
import type { Route } from '@phuot/shared';

class ElementTarget extends EventTarget {
  isContentEditable = false;
  tagName = 'DIV';
  closest() {
    return /^(INPUT|TEXTAREA|SELECT)$/.test(this.tagName) ? this : null;
  }
}
class Key extends Event {
  code = 'KeyH';
  repeat = false;
  ctrlKey = false;
  altKey = false;
  metaKey = false;
}
const ride = { preparing: false, paused: false, finished: false, tandemRole: 'solo' as const };
beforeEach(() => {
  vi.stubGlobal('HTMLElement', ElementTarget);
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', new EventTarget());
});
afterEach(() => {
  useGameStore.setState(null, true);
  vi.unstubAllGlobals();
});

describe('horn input gates', () => {
  it('allows solo, driver and pillion, rejects walker, missing session and fly', () => {
    for (const tandemRole of ['solo', 'driver', 'passenger'] as const) {
      expect(hornRideEnabled({ ...ride, tandemRole })).toBe(true);
    }
    expect(hornRideEnabled({ ...ride, tandemRole: 'walker' })).toBe(false);
    expect(hornRideEnabled(undefined)).toBe(false);
    expect(hornRideEnabled(ride, true)).toBe(false);
  });
  it.each(['preparing', 'paused', 'finished'] as const)('rejects %s', (flag) => {
    expect(hornRideEnabled({ ...ride, [flag]: true })).toBe(false);
  });
  it.each(['photo', 'cutscene', 'activeCrash', 'activeRescue'] as const)('rejects %s', (flag) => {
    expect(hornRideEnabled({ ...ride, [flag]: {} })).toBe(false);
  });
  it.each(['repeat', 'ctrlKey', 'altKey', 'metaKey'] as const)('rejects %s key events', (flag) => {
    const event = new Key('keydown');
    event[flag] = true;
    expect(hornKeyAllowed(event as KeyboardEvent)).toBe(false);
  });
  it('handles only unconsumed H', () => {
    const event = new Key('keydown', { cancelable: true });
    expect(hornKeyAllowed(event as KeyboardEvent)).toBe(true);
    event.preventDefault();
    expect(hornKeyAllowed(event as KeyboardEvent)).toBe(false);
    const other = new Key('keydown');
    other.code = 'KeyW';
    expect(hornKeyAllowed(other as KeyboardEvent)).toBe(false);
  });
  it.each(['INPUT', 'TEXTAREA', 'SELECT', 'editable'])('ignores typing in %s', (tag) => {
    const target = new ElementTarget();
    target.tagName = tag;
    target.isContentEditable = tag === 'editable';
    const event = new Key('keydown');
    target.dispatchEvent(event);
    expect(hornKeyAllowed(event as KeyboardEvent)).toBe(false);
  });
  it('H preserves held throttle and autopilot', () => {
    const route: Route = {
      schemaVersion: 1,
      id: 'road',
      name: 'Road',
      lengthM: 10000,
      attribution: ['test'],
      generatedAt: '2026-01-01T00:00:00Z',
      origin: { lat: 0, lon: 0 },
      points: [0, 10000].map((distM) => ({ distM, x: distM, y: 0, elevM: 0, lat: 0, lon: 0 })),
      stops: [],
    };
    const session = new SimSession(
      defaultMotorbike,
      difficulties,
      new URLSearchParams('skipPrep=1'),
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
    );
    const keyboard = new RideKeyboard();
    try {
      const throttle = new Key('keydown');
      throttle.code = 'KeyW';
      window.dispatchEvent(throttle);
      keyboard.update(1);
      const before = keyboard.input.throttle;
      window.dispatchEvent(new Key('keydown'));
      expect(keyboard.update(0).throttle).toBe(before);
      const release = new Key('keyup');
      release.code = 'KeyW';
      window.dispatchEvent(release);
      session.toggleAutopilot();
      expect(session.autopilotOn).toBe(true);
      window.dispatchEvent(new Key('keydown'));
      expect(session.autopilotOn).toBe(true);
    } finally {
      keyboard.dispose();
    }
  });
});
