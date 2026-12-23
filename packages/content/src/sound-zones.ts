import { createLocalProjection, parseSoundZones, projectOntoPolyline } from '@phuot/shared';
import type { SoundZone } from '@phuot/shared';
import { haGiangNetwork } from './network.ts';
import { haGiangPois } from './pois.ts';

function segmentById(id: string) {
  const segment = haGiangNetwork.segments.find((entry) => entry.id === id);
  if (!segment) throw new Error(`Unknown sound zone segment: ${id}`);
  return segment;
}

// Radii are authored ambience extents, not surveyed settlement/forest boundaries.
// Anchors and clipping limits always come from the playable network or its POIs.
function around(
  id: string,
  kind: SoundZone['kind'],
  segmentId: string,
  distM: number,
  radiusM: number,
): SoundZone {
  return {
    id,
    kind,
    segmentId,
    fromM: Math.max(0, distM - radiusM),
    toM: Math.min(segmentById(segmentId).lengthM, distM + radiusM),
    fadeM: 500,
  };
}

function atStop(id: string, kind: SoundZone['kind'], segmentId: string, radiusM: number) {
  const stop = segmentById(segmentId).stops.find((entry) => entry.id === id);
  if (!stop) throw new Error(`Missing sound zone stop: ${id}`);
  return around(`${kind}-${id}`, kind, segmentId, stop.distM, radiusM);
}

function atJunction(id: string, radiusM: number): SoundZone[] {
  const junction = haGiangNetwork.junctions.find((entry) => entry.id === id);
  if (!junction) throw new Error(`Missing sound zone junction: ${id}`);
  return junction.attachments.map((attachment) =>
    around(
      `village-${id}-${attachment.segmentId}`,
      'village',
      attachment.segmentId,
      attachment.distM,
      radiusM,
    ),
  );
}

// Tam Sơn / Quản Bạ: an actual lodging POI in the town, not the mountain pass stop.
const quanBa = haGiangPois.pois.find((poi) => poi.id === 'lodging-node-3282237851');
if (!quanBa) throw new Error('Missing Quản Bạ sound zone POI');

// Na Khê pine forest location, checked 2026-12-23:
// https://tourtrips.org/blogs/local/rung-thong-yen-minh-ha-giang
// https://tanitour.vn/rung-thong-yen-minh-na-khe/
// Project the geographic landmark onto the actual road. Interpolate stored distM:
// distanceAlong measures smoothed geometry and is NOT the network odometer.
const main = segmentById('ha-giang');
const projection = createLocalProjection(haGiangNetwork.origin);
const forest = projectOntoPolyline(
  main.points,
  projection.toLocal({ lat: 23.167257, lon: 105.055077 }),
);
if (forest.offset > 100) throw new Error('Yên Minh forest is too far from the network');
const before = main.points[forest.segmentIndex]!;
const after = main.points[forest.segmentIndex + 1]!;
const forestM = before.distM + forest.t * (after.distM - before.distM);

export const haGiangSoundZones = parseSoundZones([
  around('forest-yen-minh-na-khe', 'forest', main.id, forestM, 1_500),
  atStop('tp-ha-giang', 'village', main.id, 1_500),
  around(
    'village-quan-ba',
    'village',
    quanBa.segmentId ?? haGiangPois.routeId,
    quanBa.distM,
    1_800,
  ),
  atStop('yen-minh', 'village', main.id, 1_500),
  atStop('dinh-thu-ho-vuong', 'village', main.id, 800),
  ...atJunction('re-sa-phin', 800),
  atStop('cot-co-lung-cu', 'village', 'lung-cu-cot-co', 1_000),
  atStop('pho-co-dong-van', 'village', main.id, 1_500),
  atStop('meo-vac', 'village', main.id, 1_500),
  ...atJunction('nga-ba-meo-vac', 1_500),
  atStop('du-gia', 'village', 'vong-du-gia', 1_000),
  ...atJunction('nga-ba-ql34', 1_500),
  atStop('ma-pi-leng', 'pass', main.id, 2_000),
  atStop('cong-troi-quan-ba', 'pass', main.id, 1_200),
  atStop('doc-tham-ma', 'pass', main.id, 1_000),
  atStop('doc-bac-sum', 'pass', main.id, 1_500),
]);
