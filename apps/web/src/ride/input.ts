import { useGameStore } from '../state/game-store';
import type { RideInput } from '@phuot/shared';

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

export class RideKeyboard {
  readonly input: RideInput = { throttle: 0, brake: 0, steer: 0 };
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

  private publishKeys() {
    useGameStore
      .getState()
      ?.session.setAutopilotKeys(
        Number(this.pressed.has('KeyD') || this.pressed.has('ArrowRight')) -
          Number(this.pressed.has('KeyA') || this.pressed.has('ArrowLeft')),
        this.pressed.has('KeyW') ||
          this.pressed.has('ArrowUp') ||
          this.pressed.has('KeyS') ||
          this.pressed.has('ArrowDown'),
      );
  }

  release = () => {
    // A lost keyup must never leave the throttle held after switching windows.
    this.pressed.clear();
    this.publishKeys();
    this.input.throttle = this.input.brake = this.input.steer = 0;
  };

  private visibility = () => {
    if (document.hidden) this.release();
  };

  update(dtS: number): RideInput {
    this.publishKeys();
    const throttle = Number(this.pressed.has('KeyW') || this.pressed.has('ArrowUp'));
    const brake = Number(this.pressed.has('KeyS') || this.pressed.has('ArrowDown'));
    const steer =
      Number(this.pressed.has('KeyD') || this.pressed.has('ArrowRight')) -
      Number(this.pressed.has('KeyA') || this.pressed.has('ArrowLeft'));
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
