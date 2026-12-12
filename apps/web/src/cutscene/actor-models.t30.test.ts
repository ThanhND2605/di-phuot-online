import { describe, expect, it, vi } from 'vitest';
import { Box3, InstancedMesh, Mesh, PerspectiveCamera } from 'three';
import { evaluateCutscene } from '@phuot/shared';
import { cutscenes } from '@phuot/content';
import { ActorResources, createProp } from './actor-models';
import { CutsceneStage } from './CutsceneStage';

describe('T30 animated props', () => {
  it('keeps the attendant at least 0.6 m from the bike at every actor keyframe', () => {
    const scene = cutscenes.find((candidate) => candidate.id === 'do-xang');
    if (!scene) throw new Error('Missing refueling scene');
    const stage = new CutsceneStage(scene, { x: 0, y: 0, elevM: 0, headingRad: 0 });
    const camera = new PerspectiveCamera();
    let offset = 0;
    try {
      for (const shot of scene.shots) {
        const times = new Set(
          shot.actors.flatMap((actor) => actor.keyframes.map((frame) => frame.atS)),
        );
        for (const time of times) {
          const state = evaluateCutscene(scene, offset + time);
          const attendant = state.actors.find((actor) => actor.id === 'attendant');
          const bike = state.actors.find((actor) => actor.id === 'bike');
          if (!attendant || !bike) throw new Error('Missing refueling actors');
          expect(
            Math.hypot(
              attendant.position.right - bike.position.right,
              attendant.position.forward - bike.position.forward,
            ),
          ).toBeGreaterThanOrEqual(0.6);
          expect(attendant.position.up).toBe(0);
          stage.update(camera, offset + time);
          const personModel = stage.group.getObjectByName('attendant');
          const bikeModel = stage.group.getObjectByName('bike');
          if (!personModel || !bikeModel) throw new Error('Missing staged actors');
          // Origin distance alone can pass while an extended arm still intersects the bike.
          expect(
            new Box3()
              .setFromObject(personModel)
              .intersectsBox(new Box3().setFromObject(bikeModel)),
          ).toBe(false);
        }
        offset += shot.durationS;
      }
    } finally {
      stage.dispose();
    }
  });

  it('updates the counter at a bounded rate, stops after filling and releases its instance buffer', () => {
    const resources = new ActorResources();
    const pump = createProp(resources, 'fuel-pump');
    const display = pump.group.children.find((node) => node instanceof InstancedMesh);
    if (!(display instanceof InstancedMesh)) throw new Error('Missing pump display');
    pump.pose('idle', 0);
    const initial = Array.from(display.instanceMatrix.array);
    pump.pose('idle', 0.1);
    expect(Array.from(display.instanceMatrix.array)).toEqual(initial);
    pump.pose('idle', 3);
    expect(Array.from(display.instanceMatrix.array)).not.toEqual(initial);
    pump.pose('idle', 4);
    const filled = Array.from(display.instanceMatrix.array);
    pump.pose('idle', 6);
    expect(Array.from(display.instanceMatrix.array)).toEqual(filled);
    const release = vi.spyOn(display, 'dispose');
    pump.dispose?.();
    expect(release).toHaveBeenCalledOnce();
    resources.dispose();
  });

  it.each(['noodle-bowl', 'thang-co-pot', 'porridge-bowl', 'tea-set'])(
    '%s moves steam while reusing its geometry and material',
    (look) => {
      const resources = new ActorResources();
      const dish = createProp(resources, look);
      const steam = dish.group.children.filter(
        (node) => node instanceof Mesh && node.material === resources.steam,
      );
      expect(steam).toHaveLength(4);
      dish.pose('idle', 0);
      const positions = steam.map((node) => node.position.clone());
      dish.pose('idle', 0.5);
      expect(steam.every((node, i) => !node.position.equals(positions[i]!))).toBe(true);
      const release = vi.spyOn(resources.steam, 'dispose');
      dish.dispose?.();
      expect(release).not.toHaveBeenCalled();
      resources.dispose();
      expect(release).toHaveBeenCalledOnce();
    },
  );

  it('preserves filled digits across the shot cut and disposes each old display', () => {
    const scene = cutscenes.find((candidate) => candidate.id === 'do-xang');
    if (!scene) throw new Error('Missing refueling scene');
    const stage = new CutsceneStage(scene, { x: 0, y: 0, elevM: 0, headingRad: 0 });
    const camera = new PerspectiveCamera();
    const display = () => {
      const node = stage.group
        .getObjectByName('fuel-pump')
        ?.children.find((child) => child instanceof InstancedMesh);
      if (!(node instanceof InstancedMesh)) throw new Error('Missing display');
      return node;
    };
    stage.update(camera, 3.99);
    const old = display();
    const release = vi.spyOn(old, 'dispose');
    stage.update(camera, 4);
    expect(release).toHaveBeenCalledOnce();
    const filled = Array.from(display().instanceMatrix.array);
    stage.update(camera, 5.9);
    expect(Array.from(display().instanceMatrix.array)).toEqual(filled);
    stage.dispose();
  });
});
