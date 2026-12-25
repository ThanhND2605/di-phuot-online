import { HORN_RATE_WINDOW_MS } from '@phuot/shared';
import { describe, expect, it, vi } from 'vitest';
import { createWaveClient } from './wave-client';

function setup() {
  let now = 1_000_000;
  let hidden = false;
  const client = createWaveClient({ now: () => now, hidden: () => hidden });
  return {
    client,
    tick: (ms: number) => (now += ms),
    hide: () => (hidden = true),
  };
}

describe('wave client', () => {
  it('waves once per send and recharges like the horn', () => {
    const { client, tick } = setup();
    const wave = vi.fn();
    client.attach({ enabled: () => true, wave });
    let sent = 0;
    while (client.send()) sent++;
    expect(sent).toBeGreaterThan(0);
    expect(sent).toBeLessThan(20);
    expect(wave).toHaveBeenCalledTimes(sent);
    expect(client.limitedUntil()).toBe(1_000_000 + HORN_RATE_WINDOW_MS);
    tick(HORN_RATE_WINDOW_MS + 1);
    expect(client.limitedUntil()).toBe(0);
    expect(client.send()).toBe(true);
  });

  it('does nothing without a ride, while disabled, in a hidden tab or after detaching', () => {
    const { client, hide } = setup();
    const wave = vi.fn();
    expect(client.send()).toBe(false);
    client.attach({ enabled: () => false, wave });
    expect(client.send()).toBe(false);
    const detach = client.attach({ enabled: () => true, wave });
    hide();
    expect(client.send()).toBe(false);
    detach();
    expect(client.send()).toBe(false);
    expect(wave).not.toHaveBeenCalled();
  });
});
