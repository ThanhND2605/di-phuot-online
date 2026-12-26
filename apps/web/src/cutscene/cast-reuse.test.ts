import { cutscenes } from '@phuot/content';
import { PerspectiveCamera, SkinnedMesh } from 'three';
import type { BufferGeometry } from 'three';
import { expect, it, vi } from 'vitest';
import { CutsceneStage } from './CutsceneStage';

it('keeps the shapes of whoever plays on after a cut, and frees them with the stage', () => {
  const scene = cutscenes.find(({ id }) => id === 'nghi-chan');
  if (!scene || scene.shots.length < 2) throw new Error('The scene needs a cut');
  const stage = new CutsceneStage(scene, { x: 0, y: 0, elevM: 0, headingRad: 0 });
  const camera = new PerspectiveCamera();
  const shapes = () => {
    const found = new Set<BufferGeometry>();
    stage.group.traverse((part) => {
      if (part instanceof SkinnedMesh) found.add(part.geometry as BufferGeometry);
    });
    return found;
  };
  stage.update(camera, 0);
  const before = shapes();
  const freed = vi.fn();
  for (const geometry of before) geometry.addEventListener('dispose', () => freed(geometry));
  stage.update(camera, scene.shots[0]!.durationS + 0.01);
  const staying = [...shapes()].filter((geometry) => before.has(geometry));
  expect(staying.length).toBeGreaterThanOrEqual(3);
  for (const geometry of staying) expect(freed).not.toHaveBeenCalledWith(geometry);
  stage.dispose();
  for (const geometry of before) expect(freed).toHaveBeenCalledWith(geometry);
  expect(freed).toHaveBeenCalledTimes(before.size);
});
