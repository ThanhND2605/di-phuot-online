import { describe, expect, it, vi, type MockInstance } from 'vitest';
import { cutscenes } from '@phuot/content';
import { evaluateCutscene } from '@phuot/shared';
import type { Cutscene } from '@phuot/shared';
import { Mesh, PerspectiveCamera, Vector3 } from 'three';
import { localToWorld, worldHeading } from './local-frame.ts';
import { CutsceneStage } from './CutsceneStage.ts';
import { ActorResources, createProp, VillagerModel } from './actor-models.ts';
import type { Action } from './actor-models.ts';

const frame = { x: 10, y: 20, elevM: 100, headingRad: 0 };

describe('local frame', () => {
  it('maps north-facing right/up/forward to east/elevation/north', () => {
    expect(localToWorld({ right: 2, up: 3, forward: 4 }, frame)).toEqual({ x: 12, y: 103, z: -24 });
  });
  it('maps east-facing right to south and forward to east', () => {
    const out = new Vector3();
    expect(
      localToWorld({ right: 2, up: 3, forward: 4 }, { ...frame, headingRad: Math.PI / 2 }, out),
    ).toBe(out);
    expect(out.x).toBeCloseTo(14);
    expect(out.y).toBe(103);
    expect(out.z).toBeCloseTo(-18);
  });
  it('adds clockwise headings and wraps to [-PI, PI)', () => {
    expect(worldHeading(Math.PI / 4, Math.PI / 2)).toBeCloseTo((3 * Math.PI) / 4);
    expect(worldHeading(Math.PI, Math.PI / 2)).toBeCloseTo(-Math.PI / 2);
    expect(worldHeading(-3 * Math.PI, 0)).toBeCloseTo(-Math.PI);
  });
  it('rejects every non-finite input', () => {
    for (const value of [NaN, Infinity, -Infinity]) {
      for (const key of ['right', 'up', 'forward']) {
        expect(() => localToWorld({ right: 0, up: 0, forward: 0, [key]: value }, frame)).toThrow(
          RangeError,
        );
      }
      for (const key of ['x', 'y', 'elevM', 'headingRad']) {
        expect(() =>
          localToWorld({ right: 0, up: 0, forward: 0 }, { ...frame, [key]: value }),
        ).toThrow(RangeError);
      }
      expect(() => worldHeading(value, 0)).toThrow(RangeError);
      expect(() => worldHeading(0, value)).toThrow(RangeError);
    }
  });
});

describe('CutsceneStage', () => {
  const rest = cutscenes.find((c) => c.id === 'nghi-chan')!;
  it('places the shot at 3 seconds, points the camera, and releases models', () => {
    const anchor = { ...frame, headingRad: Math.PI / 2 };
    const stage = new CutsceneStage(rest, anchor);
    const camera = new PerspectiveCamera();
    const state = stage.update(camera, 3);
    expect(state.shotIndex).toBe(1);
    expect(stage.group.children.length).toBe(rest.shots[1]!.actors.length);
    expect(camera.position.x).toBeCloseTo(12.5);
    expect(camera.position.y).toBeCloseTo(101.5);
    expect(camera.position.z).toBeCloseTo(-17.5);
    const target = new Vector3();
    localToWorld(state.camera.lookAt, anchor, target);
    expect(
      camera.getWorldDirection(new Vector3()).distanceTo(target.sub(camera.position).normalize()),
    ).toBeLessThan(1e-10);
    for (const actor of evaluateCutscene(rest, 3).actors) {
      const group = stage.group.getObjectByName(actor.id)!;
      expect(
        group.position.distanceTo(new Vector3().copy(localToWorld(actor.position, anchor))),
      ).toBeLessThan(1e-10);
      expect(group.rotation.y).toBeCloseTo(-worldHeading(actor.headingRad, anchor.headingRad));
    }
    const neighbour = stage.group.getObjectByName('neighbour')!;
    stage.update(camera, 4);
    expect(stage.group.getObjectByName('neighbour')).toBe(neighbour);
    const disposals: ReturnType<typeof vi.spyOn>[] = [];
    stage.group.traverse((object) => {
      if (object instanceof Mesh && !disposals.some((spy) => spy === object.geometry.dispose))
        disposals.push(vi.spyOn(object.geometry, 'dispose'));
    });
    stage.dispose();
    expect(stage.group.children).toHaveLength(0);
    for (const spy of disposals) expect(spy).toHaveBeenCalledTimes(1);
    stage.dispose();
    expect(() => stage.update(camera, 0)).toThrow('disposed');
  });
  it('replaces actors on shot changes, including backwards seeking', () => {
    const scene: Cutscene = { ...rest, shots: [rest.shots[0]!, { ...rest.shots[1]!, actors: [] }] };
    const stage = new CutsceneStage(scene, frame);
    const camera = new PerspectiveCamera();
    stage.update(camera, 0);
    expect(stage.group.children).toHaveLength(3);
    stage.update(camera, 3);
    expect(stage.group.children).toHaveLength(0);
    stage.update(camera, 1);
    expect(stage.group.children).toHaveLength(3);
    stage.dispose();
  });
  it('keeps NPC resources with the stage and resets all action joints deterministically', () => {
    const resources = new ActorResources();
    const releases: MockInstance[] = [];
    for (const look of ['hmong-indigo', 'dao-red', 'tay-plain', 'indigo']) {
      const npc = new VillagerModel(resources, look);
      const actions: Action[] = [
        'idle',
        'walk',
        'wave',
        'kneel',
        'push',
        'hand-over',
        'eat',
        'fix',
        'lie',
        'sit',
      ];
      for (const action of actions) {
        npc.pose(action, 1.2);
        npc.group.updateMatrixWorld(true);
        npc.group.traverse((part) =>
          expect(part.matrixWorld.elements.every(Number.isFinite)).toBe(true),
        );
      }
      npc.pose('idle', 0);
      expect(npc.group.children[0]!.position.y).toBe(0);
      npc.group.traverse((part) => {
        if (part instanceof Mesh)
          releases.push(vi.spyOn(part.geometry, 'dispose'), vi.spyOn(part.material, 'dispose'));
      });
      // Removing one NPC must not touch what the stage owns.
      npc.dispose();
    }
    expect(releases.length).toBeGreaterThan(0);
    for (const release of releases) expect(release).not.toHaveBeenCalled();
    for (const look of ['corn-grill', 'first-aid-kit', 'tow-cart', 'toolbox', 'bike']) {
      expect(createProp(resources, look).group.children.length).toBeGreaterThan(0);
    }
    resources.dispose();
    for (const release of releases) expect(release).toHaveBeenCalledTimes(1);
  });
});
