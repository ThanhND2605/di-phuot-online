import { useGameStore } from '../state/game-store';

export interface LookState {
  /** Positive looks right of the travel direction; wrapped to (−π, π]. */
  yawRad: number;
  /** Positive raises the camera to look down into valleys. */
  pitchRad: number;
  idleS: number;
}

export interface LookInputFrame {
  dragXPx: number;
  dragYPx: number;
  /** −1 looks left, 1 looks right (keyboard). */
  keyYaw: number;
  held: boolean;
}

export const LOOK_PITCH_MIN_RAD = -0.2;
export const LOOK_PITCH_MAX_RAD = 0.45;
export const LOOK_HOLD_S = 1.5;
const DRAG_RAD_PER_PX = 0.006;
// Vertical drags are mostly accidental while turning the view, so pitch responds at half rate.
const PITCH_RAD_PER_PX = 0.003;
const KEY_RAD_PER_S = 1.6;
const RETURN_PER_S = 3;
const MOVING_MPS = 1;

export const lookAhead = (): LookState => ({ yawRad: 0, pitchRad: 0, idleS: 0 });

/**
 * The view stays where the rider left it while parked (to admire a valley), and eases back
 * behind the bike shortly after they let go while moving, so steering never stays blind.
 */
export function stepLook(
  state: LookState,
  input: LookInputFrame,
  speedMps: number,
  dtS: number,
): LookState {
  const active = input.held || input.keyYaw !== 0;
  let yaw = state.yawRad + input.dragXPx * DRAG_RAD_PER_PX + input.keyYaw * KEY_RAD_PER_S * dtS;
  let pitch = state.pitchRad + input.dragYPx * PITCH_RAD_PER_PX;
  const idleS = active ? 0 : state.idleS + dtS;
  // Wrapping first makes the return below take the short way round.
  yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  pitch = Math.max(LOOK_PITCH_MIN_RAD, Math.min(LOOK_PITCH_MAX_RAD, pitch));
  if (!active && idleS > LOOK_HOLD_S && speedMps > MOVING_MPS) {
    const keep = Math.exp(-RETURN_PER_S * dtS);
    yaw *= keep;
    pitch *= keep;
    if (Math.abs(yaw) < 1e-3) yaw = 0;
    if (Math.abs(pitch) < 1e-3) pitch = 0;
  }
  return { yawRad: yaw, pitchRad: pitch, idleS };
}

/** Pointer drag (mouse or touch) on the 3D canvas plus Z/C keys. */
export class LookInput {
  state = lookAhead();
  private dragX = 0;
  private dragY = 0;
  private pointer: number | undefined;
  private keys = new Set<string>();
  private element: HTMLElement;
  private touchAction: string;

  constructor(element: HTMLElement) {
    this.element = element;
    this.touchAction = element.style.touchAction;
    // Without this a touch drag scrolls the page instead of turning the view.
    element.style.touchAction = 'none';
    element.addEventListener('pointerdown', this.down);
    element.addEventListener('pointermove', this.move);
    element.addEventListener('pointerup', this.up);
    element.addEventListener('pointercancel', this.up);
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', this.keyUp);
    window.addEventListener('blur', this.release);
  }

  private down = (event: PointerEvent) => {
    if (this.pointer !== undefined || useGameStore.getState()?.session.paused) return;
    this.pointer = event.pointerId;
    this.element.setPointerCapture(event.pointerId);
  };

  private move = (event: PointerEvent) => {
    if (event.pointerId !== this.pointer) return;
    this.dragX += event.movementX;
    this.dragY += event.movementY;
  };

  private up = (event: PointerEvent) => {
    if (event.pointerId === this.pointer) this.pointer = undefined;
  };

  private keyDown = (event: KeyboardEvent) => {
    if (event.code !== 'KeyZ' && event.code !== 'KeyC') return;
    if (
      useGameStore.getState()?.session.paused ||
      (event.target instanceof HTMLElement &&
        (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)))
    )
      return;
    this.keys.add(event.code);
  };

  private keyUp = (event: KeyboardEvent) => {
    this.keys.delete(event.code);
  };

  private release = () => {
    this.keys.clear();
    this.pointer = undefined;
  };

  update(dtS: number, speedMps: number): LookState {
    this.state = stepLook(
      this.state,
      {
        dragXPx: this.dragX,
        dragYPx: this.dragY,
        keyYaw: Number(this.keys.has('KeyC')) - Number(this.keys.has('KeyZ')),
        held: this.pointer !== undefined,
      },
      speedMps,
      dtS,
    );
    this.dragX = this.dragY = 0;
    return this.state;
  }

  dispose() {
    this.element.style.touchAction = this.touchAction;
    this.element.removeEventListener('pointerdown', this.down);
    this.element.removeEventListener('pointermove', this.move);
    this.element.removeEventListener('pointerup', this.up);
    this.element.removeEventListener('pointercancel', this.up);
    window.removeEventListener('keydown', this.keyDown);
    window.removeEventListener('keyup', this.keyUp);
    window.removeEventListener('blur', this.release);
  }
}
