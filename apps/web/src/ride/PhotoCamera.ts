import { clampPhotoCamera, stepPhotoCamera } from '@phuot/shared';
import type { PhotoCameraState } from '@phuot/shared';
import { Euler, Raycaster, Vector3 } from 'three';
import type { Camera, Group, Intersection } from 'three';

export class PhotoCamera {
  state: PhotoCameraState = { x: 0, y: 0, z: 0, yawRad: 0, pitchRad: 0 };
  groundY = 0;
  private active = false;
  private anchor = new Vector3();
  private terrain: Group | undefined;
  private ray = new Raycaster();
  private origin = new Vector3();
  private down = new Vector3(0, -1, 0);
  private hits: Intersection[] = [];
  private angles = new Euler(0, 0, 0, 'YXZ');
  private keys = new Set<string>();
  private pointer: number | undefined;
  private lastX = 0;
  private lastY = 0;
  private dragX = 0;
  private dragY = 0;
  private touchAction: string;

  private canvas: HTMLElement;

  constructor(canvas: HTMLElement) {
    this.canvas = canvas;
    this.touchAction = canvas.style.touchAction;
    canvas.addEventListener('pointerdown', this.pointerDown);
    canvas.addEventListener('pointermove', this.pointerMove);
    canvas.addEventListener('pointerup', this.pointerUp);
    canvas.addEventListener('pointercancel', this.pointerUp);
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', this.keyUp);
    window.addEventListener('blur', this.release);
    document.addEventListener('visibilitychange', this.visibility);
  }

  private keyDown = (event: KeyboardEvent) => {
    if (!this.active || !['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE'].includes(event.code))
      return;
    if (
      event.target instanceof HTMLElement &&
      (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName))
    )
      return;
    event.preventDefault();
    this.keys.add(event.code);
  };
  private keyUp = (event: KeyboardEvent) => {
    this.keys.delete(event.code);
  };
  private pointerDown = (event: PointerEvent) => {
    if (!this.active || this.pointer !== undefined) return;
    this.pointer = event.pointerId;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.canvas.setPointerCapture(event.pointerId);
  };
  private pointerMove = (event: PointerEvent) => {
    if (event.pointerId !== this.pointer) return;
    this.dragX += event.clientX - this.lastX;
    this.dragY += event.clientY - this.lastY;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
  };
  private pointerUp = (event: PointerEvent) => {
    if (event.pointerId !== this.pointer) return;
    if (this.canvas.hasPointerCapture(event.pointerId))
      this.canvas.releasePointerCapture(event.pointerId);
    this.pointer = undefined;
  };
  private release = () => {
    this.keys.clear();
    if (this.pointer !== undefined && this.canvas.hasPointerCapture(this.pointer))
      this.canvas.releasePointerCapture(this.pointer);
    this.pointer = undefined;
    this.dragX = this.dragY = 0;
  };
  private visibility = () => {
    if (document.hidden) this.release();
  };

  private groundAt = (x: number, z: number) => {
    this.origin.set(x, this.anchor.y + 1000, z);
    this.ray.set(this.origin, this.down);
    this.ray.far = 2000;
    this.hits.length = 0;
    this.terrain?.updateWorldMatrix(true, true);
    if (this.terrain) this.ray.intersectObjects(this.terrain.children, false, this.hits);
    // Missing tiles must still give the shared clamp a finite floor.
    this.groundY = this.hits[0]?.point.y ?? this.anchor.y - 50;
    return this.groundY;
  };

  enter(camera: Camera, anchor: Vector3, terrain: Group) {
    this.release();
    this.anchor.copy(anchor);
    this.terrain = terrain;
    this.angles.setFromQuaternion(camera.quaternion, 'YXZ');
    this.state = clampPhotoCamera(
      {
        x: camera.position.x,
        y: camera.position.y,
        z: camera.position.z,
        yawRad: this.angles.y,
        pitchRad: this.angles.x,
      },
      this.anchor,
      this.groundAt,
    );
    this.active = true;
    this.touchAction = this.canvas.style.touchAction;
    this.canvas.style.touchAction = 'none';
    this.apply(camera);
  }

  update(camera: Camera, dtS: number) {
    this.state = stepPhotoCamera(
      this.state,
      {
        forward: Number(this.keys.has('KeyW')) - Number(this.keys.has('KeyS')),
        right: Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA')),
        up: Number(this.keys.has('KeyE')) - Number(this.keys.has('KeyQ')),
        yawDeltaRad: -this.dragX * 0.006,
        pitchDeltaRad: -this.dragY * 0.006,
      },
      this.anchor,
      this.groundAt,
      dtS,
    );
    this.dragX = this.dragY = 0;
    this.apply(camera);
  }
  private apply(camera: Camera) {
    camera.position.set(this.state.x, this.state.y, this.state.z);
    camera.rotation.set(this.state.pitchRad, this.state.yawRad, 0, 'YXZ');
  }
  exit() {
    this.active = false;
    this.release();
    this.canvas.style.touchAction = this.touchAction;
  }
  dispose() {
    this.exit();
    this.canvas.removeEventListener('pointerdown', this.pointerDown);
    this.canvas.removeEventListener('pointermove', this.pointerMove);
    this.canvas.removeEventListener('pointerup', this.pointerUp);
    this.canvas.removeEventListener('pointercancel', this.pointerUp);
    window.removeEventListener('keydown', this.keyDown);
    window.removeEventListener('keyup', this.keyUp);
    window.removeEventListener('blur', this.release);
    document.removeEventListener('visibilitychange', this.visibility);
  }
}
