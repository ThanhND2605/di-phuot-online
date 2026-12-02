import { describe, expect, it } from 'vitest';
import { shouldThrottleRender, type RenderThrottleFlags } from './render-throttle';

const idle: RenderThrottleFlags = {
  paused: false,
  cutscene: false,
  photo: false,
  activeCrash: false,
};

describe('shouldThrottleRender', () => {
  it('renders continuously when the simulation is running', () => {
    expect(shouldThrottleRender(idle)).toBe(false);
  });

  it.each(['preparation', 'bus choice', 'event', 'backpack', 'menu', 'finished', 'rescue card'])(
    'throttles a session paused for %s without an animation',
    () => {
      expect(shouldThrottleRender({ ...idle, paused: true })).toBe(true);
    },
  );

  it.each(['regular cutscene', 'rescue tow cutscene'])(
    'renders a %s continuously while simulation stays paused',
    () => {
      expect(shouldThrottleRender({ ...idle, paused: true, cutscene: true })).toBe(false);
    },
  );

  it.each(['cutscene', 'photo', 'activeCrash'] as const)(
    'keeps rendering with %s regardless of the other flags',
    (animation) => {
      for (const paused of [false, true]) {
        for (const cutscene of [false, true]) {
          for (const photo of [false, true]) {
            for (const activeCrash of [false, true]) {
              expect(
                shouldThrottleRender({ paused, cutscene, photo, activeCrash, [animation]: true }),
              ).toBe(false);
            }
          }
        }
      }
    },
  );
});
