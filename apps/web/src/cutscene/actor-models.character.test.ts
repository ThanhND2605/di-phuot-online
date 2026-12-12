import { PerspectiveCamera } from 'three';
import { CutsceneStage } from './CutsceneStage';
import { useCharacterStore } from '../state/character-store';
import { expect, it, vi } from 'vitest';
import {
  characterColorHex,
  parseCutscene,
  DEFAULT_CHARACTER_LOOK,
  withGender,
  type CharacterLook,
} from '@phuot/shared';
import { Mesh, MeshLambertMaterial, type BufferGeometry, type Material } from 'three';
import { ActorResources, VillagerModel } from './actor-models';

const look: CharacterLook = {
  ...withGender(DEFAULT_CHARACTER_LOOK, 'female'),
  hairId: 'twin-buns',
  shirtColor: 'lavender',
  pantsColor: 'mint',
};

it('uses selected clothes and full hair on foot, retains animation, and releases resources once', () => {
  const resources = new ActorResources();
  const rider = new VillagerModel(resources, 'rider', look);
  const colors: string[] = [];
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  rider.group.traverse((object) => {
    if (object instanceof Mesh && object.material instanceof MeshLambertMaterial) {
      colors.push('#' + object.material.color.getHexString());
      geometries.add(object.geometry);
      materials.add(object.material);
    }
  });
  expect(colors).toContain(characterColorHex(look.shirtColor));
  expect(colors).toContain(characterColorHex(look.pantsColor));
  const fullHair = rider.group.getObjectByName('hair-full-twin-buns');
  if (fullHair === undefined) throw new Error('Missing selected hair');
  expect(fullHair.visible).toBe(true);
  expect(fullHair.children).toHaveLength(3);
  expect(rider.group.getObjectByName('hair-tucked-twin-buns')?.visible).toBe(false);
  expect(rider.group.getObjectByName('helmet')?.visible).toBe(false);
  rider.pose('walk', 0);
  rider.group.updateMatrixWorld(true);
  const before = rider.group.children[0]?.children.map((child) =>
    child.matrixWorld.elements.slice(),
  );
  rider.pose('walk', 0.2);
  rider.group.updateMatrixWorld(true);
  expect(
    rider.group.children[0]?.children.map((child) => child.matrixWorld.elements.slice()),
  ).not.toEqual(before);
  const releases = [...geometries, ...materials].map((resource) => vi.spyOn(resource, 'dispose'));
  resources.clearHeads();
  resources.dispose();
  for (const release of releases) expect(release).toHaveBeenCalledTimes(1);
});

it('leaves other villagers unchanged by the player choice', () => {
  const resources = new ActorResources();
  const villager = new VillagerModel(resources, 'dao-red', look);
  expect(villager.group.getObjectByName('hair-full-twin-buns')).toBeUndefined();
  resources.dispose();
});

it('snapshots the selected look for mounted and walking shots and disposes both at shot boundaries', () => {
  const previous = useCharacterStore.getState();
  useCharacterStore.setState({ look });
  const scene = parseCutscene({
    id: 'character-shots',
    shots: ['sit', 'walk'].map((action) => ({
      durationS: 3,
      camera: {
        keyframes: [
          {
            atS: 0,
            position: { right: 3, up: 2, forward: 3 },
            lookAt: { right: 0, up: 1, forward: 0 },
          },
        ],
      },
      actors: [
        {
          id: 'player',
          kind: 'rider',
          keyframes: [{ atS: 0, position: { right: 0, up: 0, forward: 0 }, headingRad: 0, action }],
        },
      ],
      subtitles: [],
    })),
  });
  const stage = new CutsceneStage(scene, { x: 0, y: 0, elevM: 0, headingRad: 0 });
  const camera = new PerspectiveCamera();
  const resources = new Set<BufferGeometry | Material>();
  const releases: ReturnType<typeof vi.spyOn>[] = [];
  const collect = () => {
    stage.group.traverse((object) => {
      if (object instanceof Mesh && object.material instanceof MeshLambertMaterial) {
        for (const resource of [object.geometry, object.material]) {
          if (resources.has(resource)) continue;
          resources.add(resource);
          releases.push(vi.spyOn(resource, 'dispose'));
        }
      }
    });
  };
  try {
    stage.update(camera, 0);
    const player = stage.group.getObjectByName('player');
    if (player === undefined) throw new Error('Missing player');
    const mounted = player.children[0];
    const walking = player.children[1];
    if (mounted === undefined || walking === undefined) throw new Error('Missing player models');
    expect(mounted.visible).toBe(true);
    expect(walking.visible).toBe(false);
    expect(mounted.getObjectByName('helmet')?.visible).toBe(true);
    expect(mounted.getObjectByName('hair-tucked-twin-buns')?.visible).toBe(true);
    collect();
    stage.update(camera, 0.5);
    expect(stage.group.getObjectByName('player')).toBe(player);
    // Later shots keep the same appearance snapshot, regardless of an unrelated store update.
    useCharacterStore.setState({ look: DEFAULT_CHARACTER_LOOK });
    stage.update(camera, 3.1);
    const walker = stage.group.getObjectByName('player')?.children[1];
    if (walker === undefined) throw new Error('Missing walker');
    expect(walker.visible).toBe(true);
    expect(walker.getObjectByName('hair-full-twin-buns')?.visible).toBe(true);
    expect(walker.getObjectByName('helmet')?.visible).toBe(false);
    const colors: string[] = [];
    walker.traverse((object) => {
      if (object instanceof Mesh && object.material instanceof MeshLambertMaterial)
        colors.push('#' + object.material.color.getHexString());
    });
    expect(colors).toContain(characterColorHex(look.shirtColor));
    expect(colors).toContain(characterColorHex(look.pantsColor));
    collect();
    stage.dispose();
    stage.dispose();
    for (const release of releases) expect(release).toHaveBeenCalledTimes(1);
  } finally {
    stage.dispose();
    useCharacterStore.setState(previous);
  }
});
