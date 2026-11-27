import { HA_GIANG_ROUTE_CONFIG, type RouteConfig } from './route-config.ts';

const saPhin = { name: 'Rẽ Sà Phìn', lat: 23.26055, lon: 105.263751 };
const maLe = { name: 'Rẽ Ma Lé', lat: 23.276258, lon: 105.341186 };
const common = { name: 'Ngã ba Lũng Cú', lat: 23.294036, lon: 105.310323 };
const flagpole = { name: 'Cột cờ Lũng Cú', lat: 23.362535, lon: 105.316195 };

export const NETWORK_BBOX = { south: 22.75, west: 104.93, north: 23.42, east: 105.45 };
export const NETWORK_JUNCTION_IDS: { segmentId: string; distM: number | 'end'; id: string }[] = [
  { segmentId: 'lung-cu-sa-phin', distM: 0, id: 're-sa-phin' },
  { segmentId: 'lung-cu-ma-le', distM: 0, id: 're-ma-le' },
  { segmentId: 'lung-cu-cot-co', distM: 0, id: 'nga-ba-lung-cu' },
  { segmentId: 'vong-du-gia', distM: 0, id: 'nga-ba-meo-vac' },
  { segmentId: 'vong-du-gia', distM: 'end', id: 'nga-ba-ql34' },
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

// Keep the return separate: routing the whole circuit would erase repeated OSM nodes.
// Geographic routing keeps OSM way 906055106 bidirectional despite its oneway=yes tag.
export const DU_GIA_LOOP_CONFIG: RouteConfig = {
  ...HA_GIANG_ROUTE_CONFIG,
  id: 'vong-du-gia',
  name: 'Mèo Vạc → Du Già → TP Hà Giang (ĐT.176, QL34)',
  bbox: NETWORK_BBOX,
  preferredRef: /176|34/,
  maxWaypointSnapM: 300,
  maxStopOffsetM: 150,
  waypoints: [
    { name: 'Mèo Vạc', lat: 23.16215, lon: 105.406334 },
    { name: 'Du Già', lat: 22.931172, lon: 105.222906 },
    { name: 'ĐT176–QL34', lat: 22.774927, lon: 105.185764 },
    { name: 'QL34–QL4C', lat: 22.830252, lon: 104.983566 },
  ],
  // OSM place node 6419224830; project onto the road rather than detouring to the node.
  stops: [{ id: 'du-gia', name: 'Du Già', kind: 'checkin', lat: 22.9311718, lon: 105.2229058 }],
};

export const NETWORK_BRANCH_CONFIGS = [...LUNG_CU_BRANCH_CONFIGS, DU_GIA_LOOP_CONFIG];
