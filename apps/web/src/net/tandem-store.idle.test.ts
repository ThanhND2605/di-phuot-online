import { describe, expect, it, vi } from 'vitest';
import { createTandemSession, type BikeShare } from '@phuot/shared';
import { createTandemStore } from './tandem-store';

const share: BikeShare = {
  fuelL: 2,
  bike: { tyre: 80, brake: 80, chain: 80, oil: 80 },
  faults: [],
};

function setup(phase: 'lobby' | 'riding') {
  let now = 0;
  const sendSignal = vi.fn().mockResolvedValue(true);
  const initial = createTandemSession('a');
  initial.state = {
    kind: 'paired',
    partnerId: 'b',
    role: 'driver',
    epoch: 0,
    partnerConnected: true,
    partnerLastSeenMs: 0,
  };
  const store = createTandemStore({
    me: 'a',
    initial,
    room: { sendSignal, onSignal: () => () => {} },
    now: () => now,
    newId: () => String(now),
    setInterval: () => undefined,
    clearInterval: () => {},
    getCtx: () => ({ phase, speedMps: 0, busy: false, share, pos: null }),
  });
  return {
    store,
    sendSignal,
    at: (value: number) => {
      now = value;
    },
  };
}

describe('idle tandem publication', () => {
  it('does not notify subscribers for unchanged ticks or ignored actions', () => {
    const { store, at } = setup('lobby');
    const notify = vi.fn();
    store.subscribe(notify);
    const before = store.getState();
    for (let ms = 0; ms < 10000; ms += 1000) {
      at(ms);
      store.getState().dispatch({ type: 'tick' });
      store.getState().dispatch({ type: 'direction', dir: 'left' });
    }
    expect(notify).not.toHaveBeenCalled();
    expect(store.getState()).toBe(before);
    store.getState().dispose();
  });

  it.each(['lobby', 'riding'] as const)('bounds idle broadcasts for 10s in %s', (phase) => {
    const { store, sendSignal, at } = setup(phase);
    for (let ms = 0; ms < 10000; ms += 20) {
      at(ms);
      if (ms % 1000 === 0) {
        store.getState().dispatch({ type: 'partner-seen' });
        store.getState().dispatch({ type: 'tick' });
      }
      if (phase === 'riding') store.getState().publishBikeState(share);
    }
    expect(sendSignal).toHaveBeenCalledTimes(phase === 'riding' ? 2 : 0);
    expect(store.getState().session.state).toMatchObject({
      role: 'driver',
      partnerConnected: true,
    });
    store.getState().dispose();
  });

  it('still notifies a genuine disconnect and delivers its transition', () => {
    const { store, at } = setup('riding');
    const notify = vi.fn();
    store.subscribe(notify);
    at(10001);
    store.getState().dispatch({ type: 'tick' });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(store.getState().session.state).toMatchObject({ partnerConnected: false });
    store.getState().dispose();
  });
});
