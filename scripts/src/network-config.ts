import { HA_GIANG_ROUTE_CONFIG, type RouteConfig } from './route-config.ts';

const saPhin = { name: 'Rẽ Sà Phìn', lat: 23.26055, lon: 105.263751 };
const maLe = { name: 'Rẽ Ma Lé', lat: 23.276258, lon: 105.341186 };
const common = { name: 'Ngã ba Lũng Cú', lat: 23.294036, lon: 105.310323 };
const flagpole = { name: 'Cột cờ Lũng Cú', lat: 23.362535, lon: 105.316195 };

export const NETWORK_BBOX = { south: 23.24, west: 105.24, north: 23.42, east: 105.38 };
export const NETWORK_JUNCTION_IDS = [
  { segmentId: 'lung-cu-sa-phin', distM: 0, id: 're-sa-phin' },
  { segmentId: 'lung-cu-ma-le', distM: 0, id: 're-ma-le' },
  { segmentId: 'lung-cu-cot-co', distM: 0, id: 'nga-ba-lung-cu' },
];

export const LUNG_CU_BRANCH_CONFIGS: RouteConfig[] = [
  {
    id: 'lung-cu-sa-phin',
    name: 'Sà Phìn → Ngã ba Lũng Cú',
    waypoints: [saPhin, common],
    stops: [],
  },
  {
    id: 'lung-cu-ma-le',
    name: 'Đồng Văn → Ma Lé → Ngã ba Lũng Cú',
    waypoints: [maLe, common],
    stops: [],
  },
  {
    id: 'lung-cu-cot-co',
    name: 'Ngã ba Lũng Cú → Cột cờ Lũng Cú',
    waypoints: [common, flagpole],
    // OSM place node 7962462262 (Lô Lô Chải) is 655 m away, beyond the 300 m stop limit.
    stops: [{ ...flagpole, id: 'cot-co-lung-cu', kind: 'checkin' as const }],
  },
].map((branch) => ({
  ...HA_GIANG_ROUTE_CONFIG,
  bbox: NETWORK_BBOX,
  // Prefer ĐT.182B so paved village connectors cannot shortcut the surveyed Ma Lé approach.
  preferredRef: /182|Lũng Cú/i,
  nonPreferredCostFactor: 3,
  maxWaypointSnapM: 300,
  maxStopOffsetM: 150,
  ...branch,
}));
