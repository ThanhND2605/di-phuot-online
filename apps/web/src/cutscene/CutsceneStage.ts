import { evaluateCutscene } from '@phuot/shared';
import type { Cutscene, CutsceneState } from '@phuot/shared';
import { Camera, Group, Vector3 } from 'three';
import { RiderModel } from '../ride/RiderModel.ts';
import { ActorResources, createProp, VillagerModel } from './actor-models.ts';
import type { StageModel } from './actor-models.ts';
import { localToWorld, worldHeading } from './local-frame.ts';
import type { PlayerFrame } from './local-frame.ts';

/** Add group to an identity/world-space parent. The caller owns camera restoration and lighting. */
export class CutsceneStage {
  readonly group = new Group();
  private readonly resources = new ActorResources();
  private readonly target = new Vector3();
  private readonly frame: PlayerFrame;
  private readonly actors = new Map<string, StageModel>();
  private readonly riders: RiderModel[] = [];
  private shotIndex = -1;
  private disposed = false;
  private readonly cutscene: Cutscene;

  constructor(cutscene: Cutscene, frame: PlayerFrame) {
    this.cutscene = cutscene;
    // Snapshot the anchor so live driving cannot drag a cutscene through the world.
    this.frame = { ...frame };
    localToWorld({ right: 0, up: 0, forward: 0 }, this.frame, this.target);
  }

  private clearActors() {
    for (const rider of this.riders) rider.dispose();
    this.riders.length = 0;
    this.group.clear();
    this.actors.clear();
  }

  private buildShot(state: CutsceneState) {
    this.clearActors();
    for (const actor of state.actors) {
      let model: StageModel;
      if (actor.kind === 'rider') {
        const rider = new RiderModel();
        this.riders.push(rider);
        model = {
          group: rider.group,
          pose(action) {
            // Use only RiderModel's public poses; its bike and body remain one owned model.
            rider.setPose(
              action === 'wave' ? 'vay-tay' : action === 'sit' ? null : 'idle',
              action === 'sit' ? 'mounted' : 'standing',
            );
          },
        };
      } else {
        model =
          actor.kind === 'villager'
            ? new VillagerModel(this.resources, actor.look)
            : createProp(this.resources, actor.look);
      }
      model.group.name = actor.id;
      this.actors.set(actor.id, model);
      this.group.add(model.group);
    }
    this.shotIndex = state.shotIndex;
  }

  update(camera: Camera, tS: number): CutsceneState {
    if (this.disposed) throw new Error('CutsceneStage is disposed');
    // The shared evaluator allocates its result; this adapter adds no per-frame vectors/models.
    const state = evaluateCutscene(this.cutscene, tS);
    if (state.shotIndex !== this.shotIndex) this.buildShot(state);
    localToWorld(state.camera.position, this.frame, camera.position);
    localToWorld(state.camera.lookAt, this.frame, this.target);
    camera.lookAt(this.target);
    camera.updateMatrixWorld();
    for (const actor of state.actors) {
      const model = this.actors.get(actor.id)!;
      localToWorld(actor.position, this.frame, model.group.position);
      model.group.rotation.set(0, -worldHeading(actor.headingRad, this.frame.headingRad), 0);
      model.pose(actor.action, state.shotTimeS);
    }
    return state;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.clearActors();
    this.resources.dispose();
    this.group.removeFromParent();
  }
}
