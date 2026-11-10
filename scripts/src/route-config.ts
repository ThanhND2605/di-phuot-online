import type { LatLon, StopKind } from '@phuot/shared';

export interface RouteConfig {
  id: string;
  name: string;
  attribution: string[];
  bbox: { south: number; west: number; north: number; east: number };
  preferredRef: RegExp;
  nonPreferredCostFactor: number;
  maxWaypointSnapM: number;
  waypoints: Array<LatLon & { name: string }>;
  stops: Array<LatLon & { id: string; name: string; kind: StopKind }>;
  maxStopOffsetM: number;
  elevationZoom: number;
  densifyMaxSegmentM: number;
  elevationSmoothingWindowM: number;
  simplifyToleranceM: number;
  outputMaxSegmentM: number;
}

export const HA_GIANG_ROUTE_CONFIG: RouteConfig = {
  id: 'ha-giang',
  name: 'Hà Giang → Mèo Vạc (QL4C)',
  attribution: ['© OpenStreetMap contributors', 'Elevation: AWS Terrain Tiles (Mapzen Terrarium)'],
  bbox: { south: 22.78, west: 104.93, north: 23.3, east: 105.45 },
  preferredRef: /4C/,
  nonPreferredCostFactor: 3,
  maxWaypointSnapM: 1000,
  waypoints: [
    { name: 'Hà Giang', lat: 22.8233, lon: 104.9836 },
    { name: 'Quản Bạ', lat: 23.064, lon: 104.997 },
    { name: 'Yên Minh', lat: 23.12, lon: 105.142 },
    { name: 'Đồng Văn', lat: 23.278, lon: 105.362 },
    { name: 'Mã Pí Lèng', lat: 23.239, lon: 105.412 },
    { name: 'Mèo Vạc', lat: 23.162, lon: 105.407 },
  ],
  // Approximate landmarks: project them onto the routed OSM road before recording distance.
  // Landmark stops use OSM viewpoint/pass/castle nodes; town stops are approximate centres.
  stops: [
    { id: 'tp-ha-giang', name: 'TP Hà Giang', kind: 'start', lat: 22.8233, lon: 104.9836 },
    { id: 'doc-bac-sum', name: 'Dốc Bắc Sum', kind: 'scenic', lat: 22.98817, lon: 104.9359 },
    {
      id: 'cong-troi-quan-ba',
      name: 'Cổng trời Quản Bạ',
      kind: 'checkin',
      lat: 23.04932,
      lon: 104.99302,
    },
    { id: 'yen-minh', name: 'Yên Minh', kind: 'rest', lat: 23.12, lon: 105.142 },
    { id: 'doc-tham-ma', name: 'Dốc Thẩm Mã', kind: 'scenic', lat: 23.169, lon: 105.19417 },
    {
      id: 'dinh-thu-ho-vuong',
      name: 'Dinh thự họ Vương',
      kind: 'checkin',
      lat: 23.25625,
      lon: 105.26209,
    },
    {
      id: 'pho-co-dong-van',
      name: 'Phố cổ Đồng Văn',
      kind: 'overnight',
      lat: 23.278,
      lon: 105.362,
    },
    { id: 'ma-pi-leng', name: 'Đèo Mã Pí Lèng', kind: 'highlight', lat: 23.24062, lon: 105.41208 },
    { id: 'meo-vac', name: 'Mèo Vạc', kind: 'finish', lat: 23.162, lon: 105.407 },
  ],
  maxStopOffsetM: 2500,
  elevationZoom: 13,
  densifyMaxSegmentM: 25,
  elevationSmoothingWindowM: 150,
  simplifyToleranceM: 2,
  outputMaxSegmentM: 50,
};
