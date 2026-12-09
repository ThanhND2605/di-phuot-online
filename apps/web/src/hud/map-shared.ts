import { createContext, type RefObject } from 'react';
import type { NetPos } from '@phuot/shared';
import type * as Libre from 'maplibre-gl';
import type { AddProtocolResponseData, Map as LibreMap } from 'maplibre-gl';
import type { RoadNetwork, Route, Poi } from '@phuot/shared';

export type MiniMapData = {
  network: RoadNetwork;
  route: Route;
  pois: readonly Poi[];
  position: RefObject<NetPos | null>;
};

export const MiniMapContext = createContext<MiniMapData | null>(null);

// Worker fetches keep browser-generated HTTP errors out of the game console as well.
const MAP_NETWORK_WORKER = `
self.onmessage = async ({ data: { url }, ports: [port] }) => {
  const controller = new AbortController();
  port.onmessage = () => controller.abort();
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error('Map request failed: ' + response.status);
    const data = await response.arrayBuffer();
    port.postMessage({ data }, [data]);
  } catch {
    port.postMessage({ error: true });
  } finally {
    port.close();
  }
};
`;
export const OPEN_FREE_MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

// Each map owns a separate protocol and worker: closing either cannot break the other.
export function mapProtocol(libre: typeof Libre, protocol: string, fail: () => void) {
  const networkUrl = URL.createObjectURL(
    new Blob([MAP_NETWORK_WORKER], { type: 'text/javascript' }),
  );
  const network = new Worker(networkUrl);
  URL.revokeObjectURL(networkUrl);
  network.onerror = fail;
  libre.addProtocol(
    protocol,
    (request, controller) =>
      new Promise((resolve, reject) => {
        const channel = new MessageChannel();
        const finish = () => {
          channel.port1.close();
          controller.signal.removeEventListener('abort', abort);
        };
        const abort = () => {
          channel.port1.postMessage('abort');
          finish();
          reject(new DOMException('Map request aborted', 'AbortError'));
        };
        channel.port1.onmessage = (event: MessageEvent<{ data: ArrayBuffer; error?: boolean }>) => {
          finish();
          if (event.data.error) {
            reject(new Error('Map request failed'));
            return;
          }
          try {
            const buffer = event.data.data;
            const data: AddProtocolResponseData =
              request.type === 'json'
                ? JSON.parse(new TextDecoder().decode(buffer))
                : request.type === 'string'
                  ? new TextDecoder().decode(buffer)
                  : buffer;
            resolve({ data });
          } catch {
            reject(new Error('Invalid map response'));
          }
        };
        controller.signal.addEventListener('abort', abort, { once: true });
        network?.postMessage({ url: request.url.slice(protocol.length + 3) }, [channel.port2]);
        if (controller.signal.aborted) abort();
      }),
  );
  return () => {
    network.terminate();
    libre.removeProtocol(protocol);
  };
}
export function addMapLayers(
  map: LibreMap,
  roadNetwork: RoadNetwork,
  haGiangRoute: Route,
  pois: readonly Poi[],
) {
  map.addSource('hud-route', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: roadNetwork.segments.map((segment) => ({
        type: 'Feature',
        properties: { segmentId: segment.id, main: segment.id === haGiangRoute.id },
        geometry: {
          type: 'LineString',
          coordinates: segment.points.map((point) => [point.lon, point.lat]),
        },
      })),
    },
  });
  map.addLayer({
    id: 'hud-route-border',
    type: 'line',
    source: 'hud-route',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': 7 },
  });
  map.addLayer({
    id: 'hud-route-line',
    type: 'line',
    source: 'hud-route',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': ['case', ['get', 'main'], '#d9855b', '#829581'],
      'line-width': ['case', ['get', 'main'], 4, 2],
    },
  });
  map.addSource('hud-pois', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: pois.map((poi) => ({
        type: 'Feature',
        properties: { kind: poi.kind },
        geometry: { type: 'Point', coordinates: [poi.lon, poi.lat] },
      })),
    },
  });
  map.addLayer({
    id: 'hud-pois',
    type: 'circle',
    source: 'hud-pois',
    paint: {
      'circle-radius': 3,
      'circle-color': [
        'match',
        ['get', 'kind'],
        'fuel',
        '#dda078',
        'food',
        '#d6b861',
        'lodging',
        '#b8a2ce',
        '#80b5cf',
      ],
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 1,
    },
  });
  map.addSource('hud-stops', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: haGiangRoute.stops.map((stop) => ({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: [stop.lon, stop.lat] },
      })),
    },
  });
  map.addLayer({
    id: 'hud-stops',
    type: 'circle',
    source: 'hud-stops',
    paint: {
      'circle-radius': 5,
      'circle-color': '#829581',
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
    },
  });
}
