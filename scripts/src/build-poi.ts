import type { LatLon, Poi, PoiKind, Route } from '@phuot/shared';

export type OverpassElement =
  | (LatLon & { type: 'node'; id: number; tags: Record<string, string> })
  | { type: 'way'; id: number; center: LatLon; tags: Record<string, string> };

export interface ManualPoi extends LatLon {
  slug: string;
  kind: PoiKind;
  name: string;
}

export function classifyElement(tags: Record<string, string>): PoiKind | undefined {
  void tags;
  throw new Error('not implemented');
}

export function buildPois(
  elements: OverpassElement[],
  route: Route,
  supplements?: ManualPoi[],
): { pois: Poi[]; gaps: Record<PoiKind, number> } {
  void elements;
  void route;
  void supplements;
  throw new Error('not implemented');
}
