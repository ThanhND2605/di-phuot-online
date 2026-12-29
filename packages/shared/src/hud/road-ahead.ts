import { clamp } from '../math/clamp.ts';
import type { Dir, NetPos } from '../network/position.ts';
import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import { sampleRouteAt } from '../world/route-sampling.ts';

type Stop = NetworkSegment['stops'][number];

export interface RoadSignAhead {
  stop: Stop;
  distM: number;
}

/** A ride along one road, from one place in one direction. */
interface Leg {
  segment: NetworkSegment;
  distM: number;
  dir: Dir;
  travelledM: number;
}

/** The nearest stop ahead on this road. A stop where the bike stands is reached, not ahead. */
function stopAhead(leg: Leg, standsHere: boolean): RoadSignAhead | undefined {
  let nearest: RoadSignAhead | undefined;
  for (const stop of leg.segment.stops) {
    const aheadM = (stop.distM - leg.distM) * leg.dir;
    if (aheadM < 0 || (standsHere && aheadM === 0)) continue;
    const distM = leg.travelledM + aheadM;
    if (!nearest || distM < nearest.distM) nearest = { stop, distM };
  }
  return nearest;
}

/** Every road that goes on from the junctions ahead, without turning round on this one. */
function legsFrom(network: RoadNetwork, leg: Leg): Leg[] {
  const roadEndM = leg.dir === 1 ? leg.segment.lengthM : 0;
  const legs: Leg[] = [];
  for (const junction of network.junctions) {
    const here = junction.attachments.find((entry) => entry.segmentId === leg.segment.id);
    if (!here) continue;
    const aheadM = (here.distM - leg.distM) * leg.dir;
    // A junction where the leg starts is behind it, unless the road ends right there.
    if (aheadM < 0 || (aheadM === 0 && here.distM !== roadEndM)) continue;
    for (const { segmentId, distM } of junction.attachments) {
      const segment = network.segments.find((entry) => entry.id === segmentId);
      if (!segment || segment === leg.segment) continue;
      for (const dir of [1, -1] as const)
        if (distM !== (dir === 1 ? segment.lengthM : 0))
          legs.push({ segment, distM, dir, travelledM: leg.travelledM + aheadM });
    }
  }
  return legs;
}

/** The nearest stop over the junctions ahead, on roads other than the closed one. */
function searchBeyond(
  network: RoadNetwork,
  start: Leg,
  closedId?: string,
): RoadSignAhead | undefined {
  const open = legsFrom(network, start);
  const seen = new Set<string>();
  let best: RoadSignAhead | undefined;
  while (open.length > 0) {
    // Nearest first, so a road that is met again over a detour can be left out.
    open.sort((a, b) => b.travelledM - a.travelledM);
    const leg = open.pop()!;
    if (best && leg.travelledM >= best.distM) break;
    const key = `${leg.segment.id} ${leg.distM} ${leg.dir}`;
    if (leg.segment.id === closedId || seen.has(key)) continue;
    seen.add(key);
    const found = stopAhead(leg, false);
    if (found && (!best || found.distM < best.distM)) best = found;
    open.push(...legsFrom(network, leg));
  }
  return best;
}

/**
 * The next place on the way the bike faces. Where its own road has none left, the sign looks past
 * the junction at the end. A place up a side road comes first there: riders on the way to the flag
 * tower want to know how far the tower is, not how far it is back to the main road.
 */
export function roadSign(
  network: RoadNetwork,
  pos: NetPos,
  mainSegmentId: string,
): RoadSignAhead | undefined {
  const segment = network.segments.find((entry) => entry.id === pos.segmentId);
  if (!segment) return undefined;
  const leg = {
    segment,
    distM: clamp(pos.distM, 0, segment.lengthM),
    dir: pos.dir,
    travelledM: 0,
  };
  return (
    stopAhead(leg, true) ?? searchBeyond(network, leg, mainSegmentId) ?? searchBeyond(network, leg)
  );
}

export interface StripWindow {
  /** Left and right end of the strip. The left one is always behind the bike. */
  fromM: number;
  toM: number;
  /** 0 at the left end, 1 at the right one. */
  rider: number;
  stops: { stop: Stop; at: number }[];
}

/** A stop this near the end of its road is the end: past it there is no way worth drawing. */
const ROAD_END_M = 75;

/** The part of the road on the strip: from the last stop over the next one to the one after it. */
export function stripWindow(segment: NetworkSegment, distM: number, dir: Dir): StripWindow {
  const hereM = clamp(distM, 0, segment.lengthM);
  const startM = dir === 1 ? 0 : segment.lengthM;
  const endM = segment.lengthM - startM;
  const inOrder = dir === 1 ? segment.stops : [...segment.stops].reverse();
  const passed = inOrder.filter((stop) => (hereM - stop.distM) * dir >= 0);
  const ahead = inOrder.slice(passed.length);
  // At the end of the road there is nothing ahead: keep the way that led there on the screen.
  if (ahead.length === 0)
    while (passed.length > 0 && Math.abs(endM - passed.at(-1)!.distM) < ROAD_END_M) passed.pop();

  const fromM = passed.at(-1)?.distM ?? startM;
  const toM = ahead[1]?.distM ?? endM;
  const at = (placeM: number) => clamp((placeM - fromM) / (toM - fromM), 0, 1);
  return {
    fromM,
    toM,
    rider: at(hereM),
    stops: inOrder
      .filter((stop) => (stop.distM - fromM) * dir >= 0 && (toM - stop.distM) * dir >= 0)
      .map((stop) => ({ stop, at: at(stop.distM) })),
  };
}

/** Heights along the strip from left to right, evenly spaced. */
export function stripHeights(
  segment: NetworkSegment,
  window: Pick<StripWindow, 'fromM' | 'toM'>,
  count: number,
): number[] {
  if (!Number.isInteger(count) || count < 2)
    throw new RangeError('a strip needs a whole number of at least two heights');
  const stepM = (window.toM - window.fromM) / (count - 1);
  return Array.from(
    { length: count },
    (_, i) => sampleRouteAt(segment.points, window.fromM + stepM * i).elevM,
  );
}
