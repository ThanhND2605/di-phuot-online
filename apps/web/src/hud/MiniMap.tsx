import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createLocalProjection, sampleRouteAt } from '@phuot/shared';
import type { NetPos, Poi, RoadNetwork, Route } from '@phuot/shared';
import type { ReactNode, RefObject } from 'react';
import type { AddProtocolResponseData, GeoJSONSource, Map as LibreMap, Marker } from 'maplibre-gl';
import { t } from '../i18n';
import type { FriendRide } from '../net/group-ride-sync';
import { paletteFor, sampleRemoteRider } from '../world/RemoteRiders';

type MiniMapData = {
  network: RoadNetwork;
  route: Route;
  pois: readonly Poi[];
  position: RefObject<NetPos | null>;
};

const MiniMapContext = createContext<MiniMapData | null>(null);

export function MiniMapProvider({
  value,
  children,
}: {
  value: MiniMapData | null;
  children: ReactNode;
}) {
  return <MiniMapContext.Provider value={value}>{children}</MiniMapContext.Provider>;
}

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
const MAP_PROTOCOL = 'hud-map';
const OPEN_FREE_MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

export function MiniMap({ friends }: { friends: readonly FriendRide[] }) {
  const context = useContext(MiniMapContext);
  const slot = useRef<HTMLDivElement>(null);
  const latestFriends = useRef(friends);
  const paintFriends = useRef<((friends: readonly FriendRide[]) => void) | undefined>(undefined);
  useEffect(() => {
    latestFriends.current = friends;
    paintFriends.current?.(friends);
  }, [friends]);
  const container = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const host = container.current;
    if (!host || !context) return;
    const { network: roadNetwork, route: haGiangRoute, pois, position: livePosition } = context;
    let disposed = false;
    let failed = false;
    let loaded = false;
    let map: LibreMap | undefined;
    let marker: Marker | undefined;
    const friendMarkers = new Map<string, Marker>();
    let network: Worker | undefined;
    let removeProtocol: (() => void) | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let paintedPosition = '';
    const currentPosition = (): NetPos =>
      livePosition.current ?? {
        segmentId: haGiangRoute.id,
        distM: 0,
        dir: 1,
      };
    const fail = () => {
      if (disposed) return;
      failed = true;
      host.dataset.minimapReady = 'false';
      setStatus('error');
    };
    const timeout = setTimeout(fail, 20_000);

    void Promise.all([
      import('maplibre-gl'),
      import('maplibre-gl/dist/maplibre-gl.css'),
      import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'),
    ])
      .then(([libre, , worker]) => {
        const projection = createLocalProjection(haGiangRoute.origin);
        const coordinates = (position = currentPosition()): [number, number] => {
          const segment = roadNetwork.segments.find((s) => s.id === position.segmentId);
          const point = projection.toLatLon(
            sampleRouteAt(segment?.points ?? haGiangRoute.points, position.distM),
          );
          return [point.lon, point.lat];
        };
        const update = () => {
          const current = currentPosition();
          const key = `${current.segmentId}:${current.distM}:${current.dir}`;
          if (disposed || failed || !map || !marker || key === paintedPosition) return;
          const position = coordinates(current);
          marker.setLngLat(position);
          map.jumpTo({ center: position });
          host.dataset.minimapLng = String(position[0]);
          host.dataset.minimapLat = String(position[1]);
          host.dataset.minimapSegment = current.segmentId;
          paintedPosition = key;
        };

        if (disposed || failed) return;
        libre.setWorkerUrl(worker.default);
        const networkUrl = URL.createObjectURL(
          new Blob([MAP_NETWORK_WORKER], { type: 'text/javascript' }),
        );
        network = new Worker(networkUrl);
        URL.revokeObjectURL(networkUrl);
        network.onerror = fail;
        libre.addProtocol(
          MAP_PROTOCOL,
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
              channel.port1.onmessage = (
                event: MessageEvent<{ data: ArrayBuffer; error?: boolean }>,
              ) => {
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
              network?.postMessage({ url: request.url.slice(MAP_PROTOCOL.length + 3) }, [
                channel.port2,
              ]);
              if (controller.signal.aborted) abort();
            }),
        );
        removeProtocol = () => libre.removeProtocol(MAP_PROTOCOL);
        map = new libre.Map({
          container: host,
          center: coordinates(),
          zoom: 11,
          interactive: false,
          attributionControl: { compact: true, customAttribution: t('world.attribution') },
          locale: { 'AttributionControl.ToggleAttribution': t('credits.title') },
          transformRequest: (url) => ({
            url: /^https?:/.test(url) ? `${MAP_PROTOCOL}://${url}` : url,
          }),
          // Attach the error listener before starting any style or tile requests.
          style: undefined,
        });
        // Hide the decorative map and markers without hiding attribution links.
        map.getCanvasContainer().setAttribute('aria-hidden', 'true');
        map.on('error', () => {
          // Keep this listener after load to consume recoverable resource errors without
          // MapLibre logging them or stopping the route and player position updates.
          if (!loaded) fail();
        });
        map.on('load', () => {
          if (disposed || failed || !map) return;
          loaded = true;
          // Keep compact credits closed initially.
          const attribution = host.querySelector<HTMLDetailsElement>('.maplibregl-ctrl-attrib');
          if (attribution) {
            attribution.querySelectorAll('a').forEach((link) => {
              link.target = '_blank';
              link.rel = 'noopener noreferrer';
            });
            if (attribution.classList.contains('maplibregl-compact-show')) {
              attribution.querySelector<HTMLElement>('summary')?.click();
            }
          }
          try {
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
            const dot = document.createElement('div');
            dot.className = 'hud-map-player';
            marker = new libre.Marker({ element: dot }).setLngLat(coordinates()).addTo(map);
            paintFriends.current = (friends) => {
              if (disposed || !map) return;
              const located = friends.flatMap((friend) => {
                const rider = sampleRemoteRider(roadNetwork, haGiangRoute.id, friend.motion);
                if (!rider) return [];
                const point = projection.toLatLon(rider.point);
                return [{ friend, lngLat: [point.lon, point.lat] as [number, number] }];
              });
              const present = new Set(located.map(({ friend }) => friend.userId));
              for (const [id, dot] of friendMarkers) {
                if (!present.has(id)) {
                  dot.remove();
                  friendMarkers.delete(id);
                }
              }
              // Use all synced friends, including riders outside the world's 1.5 km radius.
              for (const { friend, lngLat } of located) {
                let dot = friendMarkers.get(friend.userId);
                if (!dot) {
                  const element = document.createElement('div');
                  element.className = 'hud-map-friend';
                  element.style.backgroundColor = paletteFor(friend.userId).coral;
                  dot = new libre.Marker({ element }).setLngLat(lngLat).addTo(map);
                  friendMarkers.set(friend.userId, dot);
                }
                dot.getElement().title = friend.nickname;
                dot.setLngLat(lngLat);
              }
              if (slot.current) slot.current.dataset.friendDots = String(friendMarkers.size);
            };
            paintFriends.current(latestFriends.current);
            update();
            timer = setInterval(update, 200);
            const route = map.getSource<GeoJSONSource>('hud-route');
            host.dataset.minimapReady = String(
              Boolean(route && map.getLayer('hud-route-line') && map.getLayer('hud-stops')),
            );
            host.dataset.minimapSegments = roadNetwork.segments.map((s) => s.id).join(',');
            host.dataset.minimapStops = String(haGiangRoute.stops.length);
            clearTimeout(timeout);
            setStatus('ready');
          } catch {
            fail();
          }
        });
        map.setStyle(OPEN_FREE_MAP_STYLE_URL);
      })
      .catch(fail);

    return () => {
      disposed = true;
      clearTimeout(timeout);
      clearInterval(timer);
      paintFriends.current = undefined;
      for (const dot of friendMarkers.values()) dot.remove();
      friendMarkers.clear();
      marker?.remove();
      map?.remove();
      network?.terminate();
      removeProtocol?.();
    };
  }, [context]);

  return (
    <div
      ref={slot}
      className="hud-map hud-panel"
      data-friend-dots="0"
      data-testid="minimap-slot"
      data-minimap-status={status}
      aria-label={t('hud.map')}
    >
      <div ref={container} className="hud-map-canvas" />
      {status !== 'ready' && (
        <div className="hud-map-placeholder" aria-live="polite">
          <span aria-hidden="true">⌁</span>
          <strong>{t('hud.map')}</strong>
          <small>{t(status === 'error' ? 'hud.mapError' : 'hud.mapSoon')}</small>
        </div>
      )}
    </div>
  );
}
