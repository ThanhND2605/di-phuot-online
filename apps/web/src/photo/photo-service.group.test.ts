import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StoreApi } from 'zustand/vanilla';
import { useGameStore, type GameSnapshot } from '../state/game-store';

interface GroupPhotoState {
  groupCapturePending: boolean;
  status: 'idle' | 'capturing';
}
interface PhotoServiceModule {
  usePhotoStore: StoreApi<GroupPhotoState>;
  requestGroupCapture(): void;
  takeGroupCapture(): boolean;
  cancelGroupCapture(): void;
}

// Import the real service, while allowing acceptance tests for exports not implemented yet.
// Import failures deliberately propagate, so an environment error cannot masquerade as red.
const modulePath = './photo-service';
const service = (await import(modulePath)) as PhotoServiceModule;
const initialGame = useGameStore.getState();

function setPhotoMode(enabled: boolean) {
  const snapshot = {
    session: { photo: enabled ? { poseId: 'ngoi-xe' } : undefined },
  } as unknown as GameSnapshot;
  useGameStore.setState(snapshot, true);
}

function takeGroupCapture(): boolean {
  expect(service.takeGroupCapture, 'missing takeGroupCapture export').toBeTypeOf('function');
  return service.takeGroupCapture();
}

beforeEach(() => {
  service.usePhotoStore.setState(service.usePhotoStore.getInitialState(), true);
  setPhotoMode(true);
});

afterEach(() => {
  service.usePhotoStore.setState(service.usePhotoStore.getInitialState(), true);
  useGameStore.setState(initialGame, true);
});

describe('group capture pending acceptance (§3.3)', () => {
  it('defaults to no pending group capture', () => {
    expect(service.usePhotoStore.getState().groupCapturePending).toBe(false);
  });

  it('ignores requests outside photo mode', () => {
    setPhotoMode(false);
    service.requestGroupCapture();
    expect(service.usePhotoStore.getState().groupCapturePending).toBe(false);
    expect(takeGroupCapture()).toBe(false);
  });

  it('consumes an idle request exactly once and clears pending', () => {
    service.usePhotoStore.setState({ status: 'idle' });
    service.requestGroupCapture();
    expect(service.usePhotoStore.getState().groupCapturePending).toBe(true);
    expect(takeGroupCapture()).toBe(true);
    expect(service.usePhotoStore.getState().groupCapturePending).toBe(false);
    expect(takeGroupCapture()).toBe(false);
  });

  it('retains a group request while a manual capture is busy, then consumes it once idle', () => {
    service.usePhotoStore.setState({ status: 'capturing' });
    service.requestGroupCapture();
    expect(service.usePhotoStore.getState().groupCapturePending).toBe(true);
    expect(takeGroupCapture()).toBe(false);
    expect(service.usePhotoStore.getState().groupCapturePending).toBe(true);
    service.usePhotoStore.setState({ status: 'idle' });
    expect(takeGroupCapture()).toBe(true);
    expect(service.usePhotoStore.getState().groupCapturePending).toBe(false);
    expect(takeGroupCapture()).toBe(false);
  });

  it('coalesces two requests into exactly one capture', () => {
    service.requestGroupCapture();
    service.requestGroupCapture();
    expect(service.usePhotoStore.getState().groupCapturePending).toBe(true);
    expect(takeGroupCapture()).toBe(true);
    expect(service.usePhotoStore.getState().groupCapturePending).toBe(false);
    expect(takeGroupCapture()).toBe(false);
  });

  it('cancels a pending request without capturing', () => {
    service.requestGroupCapture();
    expect(service.usePhotoStore.getState().groupCapturePending).toBe(true);
    expect(service.cancelGroupCapture, 'missing cancelGroupCapture export').toBeTypeOf('function');
    service.cancelGroupCapture();
    expect(service.usePhotoStore.getState().groupCapturePending).toBe(false);
    expect(takeGroupCapture()).toBe(false);
  });

  it('discards pending when photo mode has ended before consumption', () => {
    service.requestGroupCapture();
    expect(service.usePhotoStore.getState().groupCapturePending).toBe(true);
    setPhotoMode(false);
    expect(takeGroupCapture()).toBe(false);
    expect(service.usePhotoStore.getState().groupCapturePending).toBe(false);
    setPhotoMode(true);
    expect(takeGroupCapture()).toBe(false);
  });
});
