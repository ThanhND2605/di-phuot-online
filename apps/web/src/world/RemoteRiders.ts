import { EMPTY_KEEPSAKES } from '../ride/keepsake-models';
import { remoteLabelScale } from './remote-label';
import {
  directedSampleAt,
  sampleRouteAt,
  RIDE_ROAD_HALF_WIDTH_M,
  fallbackLook,
  characterColorHex,
} from '@phuot/shared';
import type { CharacterLook, NetPos, RoadNetwork, RideMotion, TandemState } from '@phuot/shared';
import { CanvasTexture, Group, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';
import type { Camera } from 'three';
import type { FriendRide } from '../net/group-ride-sync';
import { RiderModel, type RiderPalette } from '../ride/RiderModel';
import { crashPose } from '../ride/crash-animation';
import { getLocale } from '../i18n/locale-store';
import { t, type Locale } from '../i18n';

export function friendLook(friend: { userId: string; look?: CharacterLook }): CharacterLook {
  return friend.look ?? fallbackLook(friend.userId);
}

export function friendColor(friend: { userId: string; look?: CharacterLook }): string {
  return characterColorHex(friendLook(friend).shirtColor);
}

const palettes: readonly RiderPalette[] = [
  { coral: '#8b70cc', teal: '#3fb6a2', yellow: '#ffd050' },
  { coral: '#e76a98', teal: '#6f8fd0', yellow: '#7cc98f' },
  { coral: '#3f9e78', teal: '#a58bda', yellow: '#ffae84' },
  { coral: '#4f77c8', teal: '#ff8f72', yellow: '#ffc53d' },
  { coral: '#e3a02b', teal: '#6f8fd0', yellow: '#68aacb' },
  { coral: '#b05ca4', teal: '#7cc98f', yellow: '#f7b267' },
];

export function paletteFor(userId: string): RiderPalette {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) hash = (Math.imul(hash, 31) + userId.charCodeAt(i)) | 0;
  return palettes[(hash >>> 0) % palettes.length]!;
}

// Up to nine friends ride along, mostly some way off.
const FRIEND_FINENESS = 0.35;

/** Optional network metadata keeps legacy broadcast motions compatible. */
export type NetworkMotion = RideMotion & Partial<Pick<NetPos, 'segmentId' | 'dir'>>;

export function sampleRemoteRider(
  network: RoadNetwork,
  mainSegmentId: string,
  motion: NetworkMotion,
) {
  const segmentId = motion.segmentId ?? mainSegmentId;
  const segment = network.segments.find((s) => s.id === segmentId);
  // An unknown explicit segment must not place a rider on an unrelated road.
  if (!segment) return undefined;
  const dir = motion.dir ?? 1;
  const worldPoint = motion.x !== undefined && motion.y !== undefined;
  return {
    worldPoint,
    segmentId,
    distM: motion.distM,
    point: directedSampleAt(segment.points, motion.distM, dir),
    x: motion.x,
    y: motion.y,
  };
}

export function isRemoteRiderActive(
  rider: NonNullable<ReturnType<typeof sampleRemoteRider>>,
  position: NetPos,
  point: { x: number; y: number },
) {
  if (rider.worldPoint) return Math.hypot(rider.x! - point.x, rider.y! - point.y) <= 1500;
  if (rider.segmentId === position.segmentId) return Math.abs(rider.distM - position.distM) <= 1500;
  return Math.hypot(rider.point.x - point.x, rider.point.y - point.y) <= 1500;
}

class FriendModel {
  readonly rider: RiderModel;
  readonly texture: CanvasTexture;
  readonly label: Sprite;
  private readonly canvas = document.createElement('canvas');
  private nickname: string | undefined;
  private readonly labelColor: string;
  private locale: Locale | undefined;
  activity: NonNullable<RideMotion['activity']> = 'riding';
  crashStartedAtMs = 0;
  readonly crashFrame = crashPose('light', 100);
  seen = false;
  km = 0;
  poseId: string | null = null;

  constructor(friend: FriendRide) {
    const palette = paletteFor(friend.userId);
    this.rider = new RiderModel(palette, friendLook(friend), { fineness: FRIEND_FINENESS });
    this.labelColor = palette.coral;
    this.canvas.width = 512;
    this.canvas.height = 192;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.label = new Sprite(
      new SpriteMaterial({
        map: this.texture,
        depthWrite: false,
        depthTest: false,
        fog: false,
        toneMapped: false,
      }),
    );
    // Anchor the bottom above the helmet so distance compensation never covers the rider.
    this.label.center.set(0.5, 0);
    this.label.position.y = 3;
    this.label.renderOrder = 100;
    this.rider.group.add(this.label);
    this.rename(friend.nickname);
  }

  rename(nickname: string, activity: NonNullable<RideMotion['activity']> = 'riding') {
    const locale = getLocale();
    if (nickname === this.nickname && activity === this.activity && locale === this.locale) return;
    if (activity === 'crash' && this.activity !== 'crash')
      this.crashStartedAtMs = performance.now();
    this.nickname = nickname;
    this.activity = activity;
    this.locale = locale;
    // Keep GPU texture storage stable when an activity adds or removes its second line.
    const ctx = this.canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 512, this.canvas.height);
    ctx.fillStyle = this.labelColor + 'dd';
    ctx.strokeStyle = '#29364d';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(8, 10, 496, 172, 34);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    let fontSize = 92;
    ctx.font = `800 ${fontSize}px sans-serif`;
    while (fontSize > 40 && ctx.measureText(nickname).width > 444) {
      fontSize -= 2;
      ctx.font = `800 ${fontSize}px sans-serif`;
    }
    // Preserve Unicode code points and legible letter shapes instead of squeezing long names.
    const characters = Array.from(nickname);
    let text = nickname;
    while (ctx.measureText(text).width > 444 && characters.length > 0) {
      characters.pop();
      text = characters.join('') + '…';
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.lineJoin = 'round';
    const nameY = activity === 'riding' ? 96 : 65;
    ctx.strokeText(text, 256, nameY);
    ctx.fillText(text, 256, nameY);
    if (activity !== 'riding') {
      const status = t(`group.activity.${activity}`, locale);
      let statusSize = Math.min(44, fontSize - 8);
      do {
        ctx.font = `600 ${statusSize--}px sans-serif`;
      } while (ctx.measureText(status).width > 444 && statusSize > 20);
      ctx.strokeText(status, 256, 143);
      ctx.fillText(status, 256, 143);
    }
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.rider.group.remove(this.label);
    this.label.material.dispose();
    this.texture.dispose();
    // Sprite geometry is shared by Three; disposing it would affect other labels.
    this.rider.dispose();
  }
}

export class RemoteRiders {
  readonly group = new Group();
  private readonly models = new Map<string, FriendModel>();
  count = 0;
  private friends: readonly FriendRide[] = [];
  private readonly poseStances = new Map<string, 'mounted' | 'standing'>();

  constructor(poses: readonly { id: string; stance: 'mounted' | 'standing' }[]) {
    // Cache content lookup once; pose updates reuse the existing rider and route sample.
    for (const pose of poses) this.poseStances.set(pose.id, pose.stance);
  }

  update(
    friends: readonly (FriendRide & { motion: NetworkMotion })[],
    network: RoadNetwork,
    mainSegmentId: string,
    position: NetPos,
    camera: Camera,
    poses?: ReadonlyMap<string, string>,
    groundElevM?: (x: number, y: number) => number,
    members: readonly {
      userId: string;
      look?: CharacterLook;
      keepsakes?: readonly string[];
    }[] = [],
    tandem?: TandemState,
  ) {
    this.friends = friends;
    const selfSegment = network.segments.find((s) => s.id === position.segmentId);
    const selfPoint = selfSegment && sampleRouteAt(selfSegment.points, position.distM);
    for (const model of this.models.values()) model.seen = false;
    // Remove departures before admitting newcomers so the cap cannot delay replacement.
    for (const [id, model] of this.models) {
      let present = false;
      for (const friend of friends) if (friend.userId === id) present = true;
      if (!present) {
        this.group.remove(model.rider.group);
        model.dispose();
        this.models.delete(id);
      }
    }
    this.count = 0;
    let built = false;
    for (const friend of friends) {
      let model = this.models.get(friend.userId);
      if (!model) {
        // A whole group arriving at once must not stop the picture: one newcomer per frame.
        if (built || this.models.size >= 9) continue;
        built = true;
        model = new FriendModel(friend);
        this.models.set(friend.userId, model);
        this.group.add(model.rider.group);
      }
      if (model.seen) continue;
      model.seen = true;
      const look = friendLook(friend);
      model.km = friend.motion.distM / 1000;
      model.rename(friend.nickname, friend.motion.activity ?? 'riding');
      model.poseId = poses?.get(friend.userId) ?? null;
      model.rider.setPose(model.poseId, this.poseStances.get(model.poseId ?? ''));
      const activity = friend.motion.activity;
      const passengerId = friend.motion.passengerId;
      const partner = passengerId
        ? friendLook(members.find((m) => m.userId === passengerId) ?? { userId: passengerId })
        : undefined;
      model.rider.setTravelPose(
        activity === 'walking' || activity === 'waiting-support' || activity === 'support-ride'
          ? activity
          : partner
            ? 'driver'
            : 'solo',
        look,
        partner,
        friend.keepsakes ?? EMPTY_KEEPSAKES,
        members.find((m) => m.userId === passengerId)?.keepsakes ?? EMPTY_KEEPSAKES,
      );
      const rider = sampleRemoteRider(network, mainSegmentId, friend.motion);
      model.rider.group.visible = Boolean(
        !(
          tandem?.kind === 'paired' &&
          tandem.role === 'passenger' &&
          tandem.partnerId === friend.userId
        ) &&
        rider &&
        selfPoint &&
        isRemoteRiderActive(
          rider,
          position,
          'x' in position && 'y' in position
            ? (position as NetPos & { x: number; y: number })
            : selfPoint,
        ),
      );
      if (!model.rider.group.visible || !rider) continue;
      this.count++;
      const { motion } = friend;
      const point = rider.point;
      if (motion.x !== undefined && motion.y !== undefined && motion.headingRad !== undefined) {
        const h = motion.headingRad;
        // Cancel the model's lateral offset so the broadcast world position remains authoritative.
        point.x = motion.x - Math.cos(h) * motion.lateralM;
        point.y = motion.y + Math.sin(h) * motion.lateralM;
        point.headingRad = h;
        const t = Math.min(
          1,
          Math.max(0, (Math.abs(motion.lateralM) - RIDE_ROAD_HALF_WIDTH_M - 1.5) / 2),
        );
        const weight = t * t * (3 - 2 * t);
        if (groundElevM && weight > 0) {
          const elevation = groundElevM(motion.x, motion.y);
          point.elevM += (elevation - 0.15 - point.elevM) * weight;
          point.grade +=
            (groundElevM(motion.x + Math.sin(h), motion.y + Math.cos(h)) -
              elevation -
              point.grade) *
            weight;
        }
      }
      model.rider.update(motion, point, point.grade);
      // A local transition clock avoids depending on synchronized clocks between peers.
      crashPose(
        motion.crashTier ?? 'light',
        model.activity === 'crash'
          ? Math.max(0, (performance.now() - model.crashStartedAtMs) / 1000)
          : 100,
        model.crashFrame,
      );
      model.rider.applyCrash(model.crashFrame);
      model.rider.animateTravel(motion.speedMps, performance.now() / 1000);
      const cameraDistance = camera.position.distanceTo(model.rider.group.position);
      // Nearby overlays stay readable through fog/terrain without revealing distant riders.
      model.label.visible = cameraDistance <= 200;
      // Players found the old names too large; keep the sprite near 25px at 768px/FOV65.
      const scale = remoteLabelScale(cameraDistance);
      model.label.scale.set(scale, (scale * 192) / 512, 1);
    }
  }

  get friendKeepsakes() {
    return JSON.stringify(
      [...this.models].map(([userId, model]) => ({
        userId,
        keepsakes: model.rider.personalKeepsakes,
      })),
    );
  }

  get friendLooks() {
    // Report the applied model look so telemetry also verifies the 3D/photo path.
    return JSON.stringify(
      [...this.models].map(([userId, model]) => ({ userId, look: model.rider.look })),
    );
  }

  get friendActivities() {
    return [...this.friends]
      .sort((a, b) => a.userId.localeCompare(b.userId))
      .map(({ userId, motion }) => `${userId}:${motion.activity ?? 'riding'}`)
      .join(',');
  }

  get friendSegments() {
    return [...this.friends]
      .filter(({ motion }) => motion.segmentId !== undefined)
      .sort((a, b) => a.userId.localeCompare(b.userId))
      .map(({ userId, motion }) => `${userId}:${motion.segmentId}:${motion.dir ?? 1}`)
      .join(',');
  }

  get friendPoses() {
    // Serialize only at telemetry cadence, with deterministic ordering across clients.
    return [...this.models]
      .filter(([, model]) => model.poseId !== null)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([id, model]) => `${id}:${model.poseId}`)
      .join(',');
  }

  get friendKm() {
    let result = '';
    for (const [id, model] of this.models) {
      if (!model.rider.group.visible) continue;
      result += (result ? ',' : '') + id + ':' + model.km.toFixed(2);
    }
    return result;
  }

  dispose() {
    for (const model of this.models.values()) model.dispose();
    this.models.clear();
    this.friends = [];
    this.group.clear();
    this.count = 0;
  }
}
