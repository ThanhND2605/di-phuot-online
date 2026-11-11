import type { ManualPoi } from './build-poi.ts';

export const HA_GIANG_POI_SUPPLEMENTS: ManualPoi[] = [
  // Source: https://www.openstreetmap.org/node/13146978363 (Bạch Đích, place=town),
  // verified via Overpass on 2026-11-11. Exact node coordinates, ~47 m from the route.
  // One gameplay fuel stop splits the 43.31 km OSM fuel gap at km 79.32;
  // the source verifies the town location, not the existence of a real fuel business.
  {
    slug: 'bach-dich',
    kind: 'fuel',
    name: 'Điểm tiếp xăng bổ sung Bạch Đích',
    lat: 23.1714716,
    lon: 105.0539034,
  },
];
