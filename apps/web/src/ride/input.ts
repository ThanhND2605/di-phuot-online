import { useGameStore } from '../state/game-store';
import type { RideInput } from '@phuot/shared';
import { touchDrive } from './touch-drive';

const controls = new Set([
  'KeyW',
  'ArrowUp',
  'KeyS',
  'ArrowDown',
  'KeyA',
  'ArrowLeft',
  'KeyD',
  'ArrowRight',
]);

/** Keys and fingers together: the ride does not need to know which one is driving. */
export class RideKeyboard {
  readonly input: RideInput = { throttle: 0, brake: 0, steer: 0 };
  /** Raw mix before smoothing, reused because update() runs on every simulation step. */
  private readonly target: RideInput = { throttle: 0, brake: 0, steer: 0 };
  private pressed = new Set<string>();

  constructor() {
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', this.keyUp);
    window.addEventListener('blur', this.release);
    document.addEventListener('visibilitychange', this.visibility);
  }

  private keyDown = (event: KeyboardEvent) => {
    if (useGameStore.getState()?.session.paused) {
      this.release();
      return;
    }
    if (!controls.has(event.code) && event.code !== 'KeyL') return;
    if (
      event.target instanceof HTMLElement &&
      (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName))
    )
      return;
    event.preventDefault();
    if (event.code === 'KeyL') {
      if (!event.repeat) useGameStore.getState()?.session.toggleAutopilot();
      return;
    }
    this.pressed.add(event.code);
    this.publishKeys();
  };

  private keyUp = (event: KeyboardEvent) => {
    if (!controls.has(event.code)) return;
    event.preventDefault();
    this.pressed.delete(event.code);
    this.publishKeys();
  };

  private held(letter: string, arrow: string): number {
    return Number(this.pressed.has(letter) || this.pressed.has(arrow));
  }

  private publishKeys() {
    const touch = touchDrive.read();
    this.target.throttle = Math.max(this.held('KeyW', 'ArrowUp'), touch.throttle);
    this.target.brake = Math.max(this.held('KeyS', 'ArrowDown'), touch.brake);
    const steer = this.held('KeyD', 'ArrowRight') - this.held('KeyA', 'ArrowLeft') + touch.steer;
    this.target.steer = Math.max(-1, Math.min(1, steer));
    useGameStore
      .getState()
      ?.session.setAutopilotKeys(
        this.target.steer,
        this.target.throttle > 0 || this.target.brake > 0,
      );
  }

  release = () => {
    // A lost keyup or finger lift must never leave the throttle held after switching windows.
    this.pressed.clear();
    touchDrive.release();
    this.publishKeys();
    this.input.throttle = this.input.brake = this.input.steer = 0;
  };

  private visibility = () => {
    if (document.hidden) this.release();
  };

  update(dtS: number): RideInput {
    this.publishKeys();
    const { throttle, brake, steer } = this.target;
    // Exponential response feels the same at different frame rates; braking reacts fastest.
    this.input.throttle += (throttle - this.input.throttle) * -Math.expm1(-10 * dtS);
    this.input.brake += (brake - this.input.brake) * -Math.expm1(-18 * dtS);
    this.input.steer += (steer - this.input.steer) * -Math.expm1(-9 * dtS);
    return this.input;
  }

  dispose() {
    window.removeEventListener('keydown', this.keyDown);
    window.removeEventListener('keyup', this.keyUp);
    window.removeEventListener('blur', this.release);
    document.removeEventListener('visibilitychange', this.visibility);
    this.release();
  }
}
