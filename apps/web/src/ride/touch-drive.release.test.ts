import { afterEach, describe, expect, it, vi } from 'vitest';
import { useGameStore, type GameSnapshot } from '../state/game-store';
import { touchDrive } from './touch-drive';

afterEach(() => {
  vi.restoreAllMocks();
  touchDrive.release();
});

describe('touchDrive tells its buttons', () => {
  it('that the game let go, once, and only when a finger was down', () => {
    const heard = vi.fn(() => touchDrive.read().throttle);
    const stop = touchDrive.onRelease(heard);
    touchDrive.release();
    expect(heard).not.toHaveBeenCalled();
    touchDrive.pressPedal(1, 'throttle');
    touchDrive.grabSteer(2, 1);
    touchDrive.release();
    touchDrive.release();
    expect(heard).toHaveBeenCalledTimes(1);
    // A button that looks at the drive while it hears this already finds it at rest.
    expect(heard).toHaveReturnedWith(0);
    stop();
    touchDrive.pressPedal(1, 'throttle');
    touchDrive.release();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('nothing when a finger is simply lifted', () => {
    const heard = vi.fn();
    const stop = touchDrive.onRelease(heard);
    touchDrive.pressPedal(1, 'brake');
    touchDrive.lift(1);
    expect(heard).not.toHaveBeenCalled();
    stop();
  });

  it('whether a press counted, so a paused game shows no pressed button', () => {
    expect(touchDrive.pressPedal(1, 'throttle')).toBe(true);
    expect(touchDrive.grabSteer(2, -1)).toBe(true);
    touchDrive.release();
    const paused = { session: { paused: true } } as unknown as GameSnapshot;
    vi.spyOn(useGameStore, 'getState').mockReturnValue(paused);
    expect(touchDrive.pressPedal(1, 'throttle')).toBe(false);
    expect(touchDrive.grabSteer(2, -1)).toBe(false);
    expect(touchDrive.read()).toEqual({ throttle: 0, brake: 0, steer: 0 });
  });
});
