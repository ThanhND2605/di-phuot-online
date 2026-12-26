import { Group, Mesh } from 'three';
import { Sculpt, withFineness } from '../look/shapes';
import { sharedGeometry } from '../look/shared-geometry';
import type { SharedGeometry } from '../look/shared-geometry';
import { ToonMaterial } from '../look/toon';
import { FRONT_AXLE, REAR_AXLE, WHEEL_RADIUS_M, STEERING_HEAD, type BikePaint } from './bike-parts';
import { addExciterFrame, addExciterSteering, addExciterWheel } from './bike-exciter';
import { addWaveFrame, addWaveSteering, addWaveWheel } from './bike-wave';
import { addXrFrame, addXrSteering, addXrWheel } from './bike-xr';

export { BIKE_SEATS, WHEEL_RADIUS_M } from './bike-parts';

/** Which bike is drawn; the same names as the rentals in packages/content. */
export type BikeKind = 'wave' | 'exciter' | 'xr150';
export const isBikeKind = (id: string): id is BikeKind => Object.hasOwn(BUILDS, id);

interface BikeBuild {
  frame(sculpt: Sculpt, paint: BikePaint): void;
  steering(sculpt: Sculpt, paint: BikePaint): void;
  wheel(sculpt: Sculpt): void;
  paint: BikePaint;
}
const BUILDS: Readonly<Record<BikeKind, BikeBuild>> = {
  wave: {
    frame: addWaveFrame,
    steering: addWaveSteering,
    wheel: addWaveWheel,
    paint: { main: '#E4573D', dark: '#B83C2C' },
  },
  exciter: {
    frame: addExciterFrame,
    steering: addExciterSteering,
    wheel: addExciterWheel,
    paint: { main: '#3B62C4', dark: '#26356E' },
  },
  xr150: {
    frame: addXrFrame,
    steering: addXrSteering,
    wheel: addXrWheel,
    paint: { main: '#FFF6E3', dark: '#D8402F' },
  },
};

export interface BikeOptions {
  kind?: BikeKind;
  main?: string;
  dark?: string;
  fineness?: number;
}

/**
 * A bike facing -Z with its wheels on the ground. Seat, grips, pegs and plate are at the same
 * places on every kind, so riders, friends on the back seat and stickers fit all of them.
 */
export class BikeModel {
  readonly group = new Group();
  private readonly front = new Group();
  private readonly wheels: Mesh[];
  private readonly shapes: SharedGeometry;
  private readonly material = new ToonMaterial({ vertexColors: true });
  private readonly axis = STEERING_HEAD.clone().sub(FRONT_AXLE).normalize();

  constructor({ kind = 'wave', main, dark, fineness = 1 }: BikeOptions = {}) {
    const build = BUILDS[kind];
    const paint = { main: main ?? build.paint.main, dark: dark ?? build.paint.dark };
    this.shapes = sharedGeometry(['bike', kind, paint, fineness], () =>
      withFineness(fineness, () =>
        [
          (sculpt: Sculpt) => build.frame(sculpt, paint),
          (sculpt: Sculpt) => build.steering(sculpt, paint),
          build.wheel,
        ].map((draw) => {
          const sculpt = new Sculpt();
          draw(sculpt);
          return sculpt.build();
        }),
      ),
    );
    const [frame, steering, wheel] = this.shapes.parts.map((geometry) => () => {
      const mesh = new Mesh(geometry, this.material);
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    });
    this.wheels = [wheel!(), wheel!()];
    const [frontWheel, rearWheel] = this.wheels;
    frontWheel!.position.copy(FRONT_AXLE);
    rearWheel!.position.copy(REAR_AXLE);
    // Everything that turns with the bars hangs from the steering head.
    const turned = new Group();
    turned.position.copy(STEERING_HEAD).negate();
    turned.add(steering!(), frontWheel!);
    this.front.position.copy(STEERING_HEAD);
    this.front.add(turned);
    this.group.add(frame!(), rearWheel!, this.front);
  }

  steer(angleRad: number): void {
    this.front.quaternion.setFromAxisAngle(this.axis, angleRad);
  }
  /** Rolls on by the given distance. */
  roll(distanceM: number): void {
    for (const wheel of this.wheels) wheel.rotation.x -= distanceM / WHEEL_RADIUS_M;
  }

  dispose(): void {
    this.shapes.release();
    this.material.dispose();
    this.group.removeFromParent();
  }
}
