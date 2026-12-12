import { cutsceneDurationS, type Cutscene } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import * as cutsceneModule from './cutscenes.ts';
import * as contentModule from './index.ts';
import { economy } from './economy.ts';

const mealScenes = [
  { id: 'an-com-pho', look: 'noodle-bowl' },
  { id: 'an-thang-co', look: 'thang-co-pot' },
  { id: 'an-chao-au-tau', look: 'porridge-bowl' },
  { id: 'uong-tra', look: 'tea-set' },
];
const newSceneIds = ['do-xang', ...mealScenes.map((scene) => scene.id)];

function sceneById(id: string): Cutscene {
  const scene = cutsceneModule.cutscenes.find((candidate) => candidate.id === id);
  if (scene === undefined) throw new Error(`Missing T30 cutscene: ${id}`);
  return scene;
}

function isStringMap(value: unknown): value is Record<string, string> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((entry) => typeof entry === 'string')
  );
}

function mealMapping(module: object): Record<string, string> {
  const value: unknown = 'mealCutscenes' in module ? module.mealCutscenes : undefined;
  if (!isStringMap(value)) throw new Error('Missing or invalid mealCutscenes export');
  return value;
}

function hasProp(scene: Cutscene, look: string): boolean {
  return scene.shots.some((shot) =>
    shot.actors.some((actor) => actor.kind === 'prop' && actor.look === look),
  );
}

describe('T30 content acceptance', () => {
  it.each(['nghi-chan', ...newSceneIds])('%s exists and lasts between 3 and 8 seconds', (id) => {
    const duration = cutsceneDurationS(sceneById(id));
    expect(duration).toBeGreaterThanOrEqual(3);
    expect(duration).toBeLessThanOrEqual(8);
  });

  it('maps exactly the meals in the real economy to their dedicated scenes', () => {
    const mapping = mealMapping(cutsceneModule);
    expect(Object.keys(mapping).sort()).toEqual(economy.meals.map((meal) => meal.id).sort());
    expect(mapping).toEqual({
      'com-pho': 'an-com-pho',
      'thang-co': 'an-thang-co',
      'chao-au-tau': 'an-chao-au-tau',
      tra: 'uong-tra',
    });
    const ids = Object.values(mapping);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain('ngo-nuong');
    for (const id of ids) expect(sceneById(id).id).toBe(id);
  });

  it('also exports mealCutscenes from the public content index', () => {
    const mapping = mealMapping(contentModule);
    expect(mapping).toEqual(mealMapping(cutsceneModule));
  });

  it.each(mealScenes)(
    '$id has a table and its dish together, and a rider sitting or eating',
    ({ id, look }) => {
      const scene = sceneById(id);
      expect(
        scene.shots.some((shot) =>
          ['cafe-table', look].every((propLook) =>
            shot.actors.some((actor) => actor.kind === 'prop' && actor.look === propLook),
          ),
        ),
      ).toBe(true);
      expect(
        scene.shots.some((shot) =>
          shot.actors.some(
            (actor) =>
              actor.kind === 'rider' &&
              actor.keyframes.some((frame) => frame.action === 'sit' || frame.action === 'eat'),
          ),
        ),
      ).toBe(true);
    },
  );

  it.each(mealScenes)("$id does not reuse another meal scene's dish prop", ({ id, look }) => {
    expect(hasProp(sceneById(id), look)).toBe(true);
    for (const other of mealScenes.filter((scene) => scene.id !== id)) {
      expect(hasProp(sceneById(other.id), look), `${look} must be absent from ${other.id}`).toBe(
        false,
      );
    }
  });

  it('do-xang has a fuel pump, bike, attendant and rider', () => {
    const scene = sceneById('do-xang');
    expect(hasProp(scene, 'fuel-pump')).toBe(true);
    expect(hasProp(scene, 'bike')).toBe(true);
    const actors = scene.shots.flatMap((shot) => shot.actors);
    expect(actors.some((actor) => actor.kind === 'villager')).toBe(true);
    expect(actors.some((actor) => actor.kind === 'rider')).toBe(true);
  });

  it.each(newSceneIds)('%s has at least one subtitle with a cutscene i18n key', (id) => {
    const subtitles = sceneById(id).shots.flatMap((shot) => shot.subtitles);
    expect(subtitles.length).toBeGreaterThan(0);
    for (const subtitle of subtitles) expect(subtitle.key).toMatch(/^cutscene\.[^.]+\.[^.]+$/);
  });

  it.each(newSceneIds)('%s keeps every actor keyframe on or above the ground', (id) => {
    for (const shot of sceneById(id).shots) {
      for (const actor of shot.actors) {
        for (const frame of actor.keyframes) {
          expect(frame.position.up, `${id}/${actor.id} at ${frame.atS}s`).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });
});
