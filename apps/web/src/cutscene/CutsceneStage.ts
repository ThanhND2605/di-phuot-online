import { useKeepsakeStore } from '../state/keepsake-store';
import { useCharacterStore } from '../state/character-store';
import { evaluateCutscene } from '@phuot/shared';
import type { Cutscene, CutsceneState } from '@phuot/shared';
import {
  Camera,
  Group,
  Vector3,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Color,
  CustomBlending,
  DstColorFactor,
  ZeroFactor,
} from 'three';
import { RiderModel } from '../ride/RiderModel.ts';
import type { BikeKind } from '../ride/bike-model.ts';
import { ActorResources, createProp, VillagerModel } from './actor-models.ts';
import type { StageModel } from './actor-models.ts';
import { localToWorld, worldHeading } from './local-frame.ts';
import type { PlayerFrame } from './local-frame.ts';

/** Add group to an identity/world-space parent. The caller owns camera restoration; the stage owns its temporary colour grade. */
export class CutsceneStage {
  readonly group = new Group();
  // Clip-space multiplication grades the world without mutating its lights or sky.
  private readonly grade = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms: { tint: { value: new Color(1, 1, 1) } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform vec3 tint; void main() { gl_FragColor = vec4(tint, 1.0); }',
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: DstColorFactor,
      blendDst: ZeroFactor,
      toneMapped: false,
    }),
  );
  private readonly resources = new ActorResources();
  private readonly target = new Vector3();
  private readonly frame: PlayerFrame;
  private readonly actors = new Map<string, StageModel>();
  private readonly riders: RiderModel[] = [];
  // Preparation is the only editor; snapshot once, outside the animation loop.
  private readonly character = useCharacterStore.getState().look;
  private shotIndex = -1;
  private disposed = false;
  private readonly cutscene: Cutscene;

  private readonly bikeKind: BikeKind;

  constructor(cutscene: Cutscene, frame: PlayerFrame, bikeKind: BikeKind = 'wave') {
    this.cutscene = cutscene;
    this.bikeKind = bikeKind;
    this.grade.frustumCulled = false;
    this.grade.renderOrder = 1000;
    this.grade.visible = false;
    // Snapshot the anchor so live driving cannot drag a cutscene through the world.
    this.frame = { ...frame };
    localToWorld({ right: 0, up: 0, forward: 0 }, this.frame, this.target);
  }

  /** Takes the cast off the stage; whoever calls the result frees what only that cast used. */
  private clearActors(): () => void {
    const models = [...this.actors.values()];
    const riders = this.riders.splice(0);
    const freePeople = this.resources.releasePeople();
    this.group.clear();
    this.actors.clear();
    return () => {
      for (const model of models) model.dispose?.();
      for (const rider of riders) rider.dispose();
      freePeople();
    };
  }

  private buildShot(state: CutsceneState) {
    // Most of the cast plays on after a cut: freed last, their shapes need not be built again.
    const freeLastShot = this.clearActors();
    const light = this.cutscene.shots[state.shotIndex]!.light ?? 'day';
    this.grade.visible = light !== 'day';
    const tint = this.grade.material.uniforms.tint!.value as Color;
    if (light === 'night') tint.setRGB(0.16, 0.23, 0.42);
    else tint.setRGB(1, 0.83, 0.68);
    if (this.grade.visible) this.group.add(this.grade);
    const seated = state.actors.some((actor) => actor.look === 'stool');
    for (const actor of state.actors) {
      let model: StageModel;
      if (actor.kind === 'rider') {
        const rider = new RiderModel(undefined, this.character, { bikeKind: this.bikeKind });
        rider.setKeepsakes(useKeepsakeStore.getState().worn);
        this.riders.push(rider);
        const walking = new VillagerModel(
          this.resources,
          'rider',
          this.character,
          useKeepsakeStore.getState().worn,
        );
        const group = new Group();
        group.add(rider.group, walking.group);
        let worn = useKeepsakeStore.getState().worn;
        model = {
          group,
          dispose: () => walking.dispose(),
          pose(action, timeS) {
            const next = useKeepsakeStore.getState().worn;
            if (next !== worn) {
              worn = next;
              rider.setKeepsakes(worn);
              walking.setKeepsakes(worn);
            }
            rider.animateTravel(0, timeS);
            // Retain the original mounted silhouette; on foot the bike is a separate prop.
            rider.group.visible = action === 'sit' && !seated;
            walking.group.visible = action !== 'sit' || seated;
            if (action === 'sit' && !seated) rider.setPose(null, 'mounted');
            else walking.pose(action, timeS, seated);
          },
        };
      } else {
        model =
          actor.kind === 'villager'
            ? new VillagerModel(this.resources, actor.look)
            : createProp(this.resources, actor.look, this.bikeKind);
      }
      model.group.name = actor.id;
      this.actors.set(actor.id, model);
      this.group.add(model.group);
    }
    freeLastShot();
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
      // Pump counters continue across cuts; character gestures remain shot-local.
      model.pose(actor.action, actor.kind === 'prop' ? tS : state.shotTimeS);
    }
    return state;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.clearActors()();
    this.resources.dispose();
    this.grade.geometry.dispose();
    this.grade.material.dispose();
    this.group.removeFromParent();
  }
}
