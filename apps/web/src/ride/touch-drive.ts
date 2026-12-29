import type { RideInput } from '@phuot/shared';
import { useGameStore } from '../state/game-store';

export type TouchPedal = 'throttle' | 'brake';

type Hold = { control: TouchPedal } | { control: 'steer'; value: number };

/** A thumb never rests exactly on the centre, so a small middle part keeps the bike straight. */
const STEER_DEAD = 0.1;

/** Fingers on the glass, oldest first: the last one on the steering pad wins. */
const fingers = new Map<number, Hold>();
const state: RideInput = { throttle: 0, brake: 0, steer: 0 };
const releaseListeners = new Set<() => void>();

/** Counts from the edge of the dead middle, so leaving it does not kick the handlebar. */
function shapeSteer(value: number): number {
  const reach = Math.min(1, Math.abs(value)) - STEER_DEAD;
  // Written so NaN lands here too, and the middle is a plain 0: the autopilot compares with 0.
  if (!(reach > 0)) return 0;
  return (Math.sign(value) * reach) / (1 - STEER_DEAD);
}

// Mixed when a finger changes, not when read: the ride reads on every simulation step.
function mix() {
  state.throttle = state.brake = state.steer = 0;
  for (const hold of fingers.values()) {
    if (hold.control === 'steer') state.steer = shapeSteer(hold.value);
    else state[hold.control] = 1;
  }
}

function hold(pointerId: number, next: Hold): boolean {
  // A press made on a paused game must not drive off by itself once the game goes on.
  if (useGameStore.getState()?.session.paused) return false;
  // Deleting first moves a finger that comes back to the end, so it counts as the last one.
  fingers.delete(pointerId);
  fingers.set(pointerId, next);
  mix();
  return true;
}

/** What the fingers ask for. RideKeyboard mixes it with the keys; the buttons only call this. */
export const touchDrive = {
  /** False when the game does not take the press, so the button must not look pressed. */
  pressPedal(pointerId: number, pedal: TouchPedal): boolean {
    return hold(pointerId, { control: pedal });
  },

  /** value: -1 is full left, 1 is full right. False when the game does not take the grab. */
  grabSteer(pointerId: number, value: number): boolean {
    return hold(pointerId, { control: 'steer', value });
  },

  moveSteer(pointerId: number, value: number) {
    const held = fingers.get(pointerId);
    // After a release the finger may still be on the glass: only a new grab may steer again.
    if (held?.control !== 'steer') return;
    held.value = value;
    mix();
  },

  lift(pointerId: number) {
    if (fingers.delete(pointerId)) mix();
  },

  release() {
    // The world releases on every paused frame; only a real let-go is news for the buttons.
    if (fingers.size === 0) return;
    fingers.clear();
    mix();
    releaseListeners.forEach((listener) => listener());
  },

  /** Tells the buttons that the game let go of every finger, so they can go back to rest. */
  onRelease(listener: () => void): () => void {
    releaseListeners.add(listener);
    return () => {
      releaseListeners.delete(listener);
    };
  },

  /** Always the same object, updated in place: read it, do not keep it. */
  read(): Readonly<RideInput> {
    return state;
  },
};
