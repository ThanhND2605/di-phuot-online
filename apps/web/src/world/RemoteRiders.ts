import { routeHeadingAt, type Route, type RouteSample } from '@phuot/shared';
import { CanvasTexture, Group, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';
import type { Camera } from 'three';
import type { FriendRide } from '../net/group-ride-sync';
import { RiderModel, type RiderPalette } from '../ride/RiderModel';

const palettes: readonly RiderPalette[] = [
  { coral: '#b9a2ef', teal: '#94d9cc', yellow: '#ffe5a1' },
  { coral: '#f5b5ce', teal: '#a6ccef', yellow: '#fff0b5' },
  { coral: '#a5d9c2', teal: '#c6b4ed', yellow: '#ffd3aa' },
  { coral: '#a9c9f3', teal: '#f3bca4', yellow: '#e5e9a3' },
  { coral: '#f2d294', teal: '#b2c7f0', yellow: '#efbfd8' },
  { coral: '#d4b6e6', teal: '#b9dfac', yellow: '#f7c3a8' },
];

export function paletteFor(userId: string): RiderPalette {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) hash = (Math.imul(hash, 31) + userId.charCodeAt(i)) | 0;
  return palettes[(hash >>> 0) % palettes.length]!;
}

class FriendModel {
  readonly rider: RiderModel;
  readonly texture: CanvasTexture;
  readonly label: Sprite;
  private readonly canvas = document.createElement('canvas');
  private nickname: string | undefined;
  private readonly labelColor: string;
  seen = false;
  km = 0;
  poseId: string | null = null;

  constructor(friend: FriendRide) {
    const palette = paletteFor(friend.userId);
    this.rider = new RiderModel(palette);
    this.labelColor = palette.coral;
    this.canvas.width = 512;
    this.canvas.height = 128;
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
    this.label.position.y = 2.9;
    this.label.renderOrder = 100;
    this.rider.group.add(this.label);
    this.rename(friend.nickname);
  }

  rename(nickname: string) {
    if (nickname === this.nickname) return;
    this.nickname = nickname;
    const ctx = this.canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 512, 128);
    ctx.fillStyle = this.labelColor + 'dd';
    ctx.strokeStyle = '#29364d';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(8, 10, 496, 108, 34);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    let fontSize = 68;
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
    ctx.strokeText(text, 256, 65);
    ctx.fillText(text, 256, 65);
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
  private route: Route | undefined;
  private headings: number[] = [];
  private readonly point: RouteSample = { x: 0, y: 0, elevM: 0, distM: 0, headingRad: 0 };
  count = 0;
  private readonly poseStances = new Map<string, 'mounted' | 'standing'>();

  constructor(poses: readonly { id: string; stance: 'mounted' | 'standing' }[]) {
    // Cache content lookup once; pose updates reuse the existing rider and route sample.
    for (const pose of poses) this.poseStances.set(pose.id, pose.stance);
  }

  // Reuse the sample object. Cached vertex headings reproduce routeHeadingAt without
  // creating its helper closures or route sample/frame objects nine times per frame.
  private sample(route: Route, distM: number) {
    const points = route.points;
    const first = points[0]!;
    const last = points[points.length - 1]!;
    const d = Math.max(first.distM, Math.min(last.distM, distM));
    let low = 0;
    let high = points.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (points[mid]!.distM <= d) low = mid + 1;
      else high = mid;
    }
    let end = low;
    let start = end - 1;
    if (end === points.length) {
      end--;
      start = end - 1;
      while (start >= 0 && points[start]!.distM === last.distM) start--;
    }
    const a = points[Math.max(0, start)]!;
    const b = points[end]!;
    const t = b.distM === a.distM ? 0 : (d - a.distM) / (b.distM - a.distM);
    const heading = this.headings[Math.max(0, start)]!;
    const delta = this.headings[end]! - heading;
    this.point.x = a.x + t * (b.x - a.x);
    this.point.y = a.y + t * (b.y - a.y);
    this.point.elevM = a.elevM + t * (b.elevM - a.elevM);
    this.point.distM = d;
    this.point.headingRad = heading + t * Math.atan2(Math.sin(delta), Math.cos(delta));
    return this.point;
  }

  update(
    friends: readonly FriendRide[],
    route: Route,
    selfDistM: number,
    camera: Camera,
    poses?: ReadonlyMap<string, string>,
  ) {
    if (this.route !== route) {
      this.route = route;
      this.headings = route.points.map((point) => routeHeadingAt(route.points, point.distM));
    }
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
    for (const friend of friends) {
      let model = this.models.get(friend.userId);
      if (!model) {
        if (this.models.size >= 9) continue;
        model = new FriendModel(friend);
        this.models.set(friend.userId, model);
        this.group.add(model.rider.group);
      }
      if (model.seen) continue;
      model.seen = true;
      model.km = friend.motion.distM / 1000;
      model.rename(friend.nickname);
      model.poseId = poses?.get(friend.userId) ?? null;
      model.rider.setPose(model.poseId, this.poseStances.get(model.poseId ?? ''));
      model.rider.group.visible = Math.abs(friend.motion.distM - selfDistM) <= 1500;
      if (!model.rider.group.visible) continue;
      this.count++;
      const before = this.sample(route, friend.motion.distM - 15);
      const elev = before.elevM;
      const dist = before.distM;
      const after = this.sample(route, friend.motion.distM + 15);
      const grade = after.distM === dist ? 0 : (after.elevM - elev) / (after.distM - dist);
      model.rider.update(friend.motion, this.sample(route, friend.motion.distM), grade);
      const cameraDistance = camera.position.distanceTo(model.rider.group.position);
      // Nearby overlays stay readable through fog/terrain without revealing distant riders.
      model.label.visible = cameraDistance <= 200;
      // At the normal 65° FOV this keeps a ~48px-high badge at 768px viewport height.
      const scale = Math.max(3.2, Math.min(64, cameraDistance * 0.32));
      model.label.scale.set(scale, scale / 4, 1);
    }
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
    this.group.clear();
    this.count = 0;
  }
}
