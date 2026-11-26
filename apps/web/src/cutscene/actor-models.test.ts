import { describe, expect, it, vi } from 'vitest';
import { Box3, Mesh, Vector3, PerspectiveCamera } from 'three';
import { parseCutscene } from '@phuot/shared';
import { ActorResources, createProp, VillagerModel } from './actor-models.ts';
import { CutsceneStage } from './CutsceneStage.ts';

describe('C2 stage resources', () => {
  it.each([
    ['sleeping-mat', [1, 0.21, 2]],
    ['lantern', [0.5, 1.61, 0.35]],
    ['house-front', [4.1, 3.1, 2.2]],
  ] as const)(
    'builds %s at the intended scale and releases shared resources once',
    (look, dimensions) => {
      const resources = new ActorResources();
      const first = createProp(resources, look);
      const second = createProp(resources, look);
      const size = new Box3().setFromObject(first.group).getSize(new Vector3());
      size.toArray().forEach((value, i) => {
        expect(value).toBeGreaterThanOrEqual(dimensions[i]! * 0.7);
        expect(value).toBeLessThanOrEqual(dimensions[i]! * 1.3);
      });
      const meshes: Mesh[] = [];
      first.group.traverse((node) => {
        if (node instanceof Mesh) meshes.push(node);
      });
      expect(meshes.length).toBeGreaterThan(0);
      const materials = new Set(
        meshes.flatMap((m) => (Array.isArray(m.material) ? m.material : [m.material])),
      );
      const geometries = new Set(meshes.map((m) => m.geometry));
      const spies = [...materials, ...geometries].map((resource) => vi.spyOn(resource, 'dispose'));
      first.group.clear();
      expect(new Box3().setFromObject(second.group).isEmpty()).toBe(false);
      spies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
      resources.dispose();
      spies.forEach((spy) => expect(spy).toHaveBeenCalledOnce());
    },
  );

  it('resets a lying rider to idle and animates walking without adding resources', () => {
    const resources = new ActorResources();
    const rider = new VillagerModel(resources, 'rider');
    const idle = new Box3().setFromObject(rider.group);
    rider.pose('lie', 0);
    expect(new Box3().setFromObject(rider.group).max.y).toBeLessThan(1);
    rider.pose('idle', 0);
    expect(new Box3().setFromObject(rider.group).max.y).toBeCloseTo(idle.max.y);
    rider.pose('walk', 0);
    const before = new Box3().setFromObject(rider.group);
    rider.pose('walk', 0.2);
    expect(new Box3().setFromObject(rider.group).equals(before)).toBe(false);
    resources.dispose();
  });

  it('restores daylight at a shot boundary and removes the grade on disposal', () => {
    const position = { right: 0, up: 1, forward: 3 };
    const shot = {
      durationS: 1,
      camera: { keyframes: [{ atS: 0, position, lookAt: { ...position, forward: 0 } }] },
      actors: [],
      subtitles: [],
    };
    const stage = new CutsceneStage(
      parseCutscene({
        id: 'lighting',
        shots: [{ ...shot, light: 'night' }, { ...shot, light: 'dawn' }, shot],
      }),
      { x: 0, y: 0, elevM: 0, headingRad: 0 },
    );
    const camera = new PerspectiveCamera();
    stage.update(camera, 0);
    const grade = stage.group.children[0]!;
    expect(grade.visible).toBe(true);
    stage.update(camera, 1);
    expect(grade.visible).toBe(true);
    stage.update(camera, 2);
    expect(grade.visible).toBe(false);
    stage.dispose();
    expect(grade.parent).toBeNull();
    expect(camera.children).toHaveLength(0);
    stage.dispose();
  });
});
