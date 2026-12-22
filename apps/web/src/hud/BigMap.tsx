import { attachQuestMarks, questCoordinates } from './quest-map-marks';
import { useContext, useEffect, useRef, useState } from 'react';
import { createLocalProjection, sampleRouteAt, questMapMarks } from '@phuot/shared';
import type { Map as LibreMap, Marker } from 'maplibre-gl';
import type { SimSession } from '../ride/sim-session';
import type { FriendRide } from '../net/group-ride-sync';
import { friendColor, sampleRemoteRider } from '../world/RemoteRiders';
import { useGameStore } from '../state/game-store';
import { t, type MessageKey } from '../i18n';
import { MiniMapContext, addMapLayers, mapProtocol, OPEN_FREE_MAP_STYLE_URL } from './map-shared';

export function BigMap({
  friends,
  close,
  session,
}: {
  friends: readonly FriendRide[];
  close: () => void;
  session: SimSession | undefined;
}) {
  const context = useContext(MiniMapContext);
  const log = useGameStore((state) => state?.questLog);
  const targets =
    session && log && context
      ? questMapMarks(session.content.quests, log, session.seasonId)
          .filter((mark) => mark.kind === 'target')
          .flatMap((mark) => {
            const coordinates = questCoordinates(mark.place, context);
            return coordinates ? mark.questIds.map((id) => ({ id, coordinates })) : [];
          })
      : [];
  const flyQuest = useRef<((point: [number, number]) => void) | undefined>(undefined);
  const dialog = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const latest = useRef(friends);
  const paint = useRef<(() => void) | undefined>(undefined);
  const fly = useRef<((id: string) => void) | undefined>(undefined);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    latest.current = friends;
    paint.current?.();
  }, [friends]);
  useEffect(() => {
    session?.setHudOverlay('map', true);
    const opener = document.activeElement;
    window.dispatchEvent(new Event('blur'));
    dialog.current?.querySelector('button')?.focus();
    const element = dialog.current;
    const mapNavigation = (event: KeyboardEvent) =>
      container.current?.contains(document.activeElement) &&
      event.target instanceof Node &&
      container.current.contains(event.target) &&
      /^(Arrow(Up|Down|Left|Right)|Equal|Minus|NumpadAdd|NumpadSubtract)$/.test(event.code);
    // Only map navigation reaches the canvas. Other keys stay isolated even when
    // dispatched outside the dialog; capture shortcuts such as Music also guard modals.
    const key = (event: KeyboardEvent) => {
      if (mapNavigation(event)) return;
      event.stopImmediatePropagation();
      if (event.code === 'Escape' || event.code === 'KeyN') {
        event.preventDefault();
        if (!event.repeat) close();
      } else if (event.code === 'Tab') {
        event.preventDefault();
        const controls = Array.from(
          dialog.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled), a[href], [tabindex="0"]',
          ) ?? [],
        );
        const index = controls.indexOf(document.activeElement as HTMLElement);
        controls[(index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus();
      }
    };
    const keyUp = (event: KeyboardEvent) => {
      if (!mapNavigation(event)) event.stopImmediatePropagation();
    };
    // MapLibre handles keys on its canvas before this native bubble boundary.
    // RideKeyboard, World and Backpack listen on window in the bubble phase.
    const stop = (event: KeyboardEvent) => event.stopPropagation();
    element?.addEventListener('keydown', stop);
    element?.addEventListener('keyup', stop);
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', keyUp, true);
    return () => {
      session?.setHudOverlay('map', false);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('keyup', keyUp, true);
      element?.removeEventListener('keydown', stop);
      element?.removeEventListener('keyup', stop);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [close, session]);

  useEffect(() => {
    const host = container.current;
    if (!host || !context) return;
    const { network, route, pois, position } = context;
    const projection = createLocalProjection(route.origin);
    const selfPosition = (): [number, number] => {
      const pos = position.current;
      const segment = network.segments.find((segment) => segment.id === pos?.segmentId);
      const point = projection.toLatLon(
        sampleRouteAt(segment?.points ?? route.points, pos?.distM ?? 0),
      );
      return [point.lon, point.lat];
    };
    const located = () =>
      latest.current.flatMap((friend) => {
        const rider = sampleRemoteRider(network, route.id, friend.motion);
        if (!rider) return [];
        const point = projection.toLatLon(rider.point);
        return [{ friend, point: [point.lon, point.lat] as [number, number] }];
      });
    let disposed = false;
    let failed = false;
    let map: LibreMap | undefined;
    let clearQuestMarks: (() => void) | undefined;
    let self: Marker | undefined;
    let release: (() => void) | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    const markers = new Map<string, Marker>();
    const fail = () => {
      if (!disposed) {
        failed = true;
        setStatus('error');
      }
    };
    const timeout = setTimeout(fail, 20_000);
    void Promise.all([
      import('maplibre-gl'),
      import('maplibre-gl/dist/maplibre-gl.css'),
      import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'),
    ])
      .then(([libre, , worker]) => {
        if (disposed || failed) return;
        libre.setWorkerUrl(worker.default);
        release = mapProtocol(libre, 'hud-big-map', fail);
        map = new libre.Map({
          container: host,
          center: selfPosition(),
          zoom: 13,
          style: undefined,
          attributionControl: false,
          locale: {
            'NavigationControl.ZoomIn': t('hud.mapZoomIn'),
            'NavigationControl.ZoomOut': t('hud.mapZoomOut'),
          },
          transformRequest: (url) => ({ url: /^https?:/.test(url) ? `hud-big-map://${url}` : url }),
        });
        flyQuest.current = (point) => map?.flyTo({ center: point, zoom: 14 });
        map.addControl(new libre.NavigationControl({ showCompass: false }));
        // Consume resource errors before and after load: tiles, glyphs and sprites
        // can fail while a valid style is still loading. The 20s load deadline
        // handles an unavailable style or a map that cannot finish loading.
        map.on('error', () => {
          // MapLibre keeps loading the remaining resources and can still emit load.
        });
        const publishView = () => {
          if (!map || disposed) return;
          const center = map.getCenter();
          host.dataset.bigMapCenter = JSON.stringify([center.lng, center.lat]);
          host.dataset.bigMapZoom = String(map.getZoom());
        };
        map.on('moveend', publishView);
        publishView();
        fly.current = (id) => {
          const friend = located().find(({ friend }) => friend.userId === id);
          if (friend) map?.flyTo({ center: friend.point, zoom: 14 });
        };
        map.on('load', () => {
          if (disposed || failed || !map) return;
          try {
            addMapLayers(map, network, route, pois);
            clearQuestMarks = attachQuestMarks(map, libre, context, dialog.current ?? host);
            const element = document.createElement('div');
            element.className = 'hud-map-player';
            self = new libre.Marker({ element }).setLngLat(selfPosition()).addTo(map);
            paint.current = () => {
              if (!map || disposed) return;
              self?.setLngLat(selfPosition());
              const friends = located();
              const ids = new Set(friends.map(({ friend }) => friend.userId));
              for (const [id, marker] of markers) {
                if (!ids.has(id)) {
                  marker.remove();
                  markers.delete(id);
                }
              }
              for (const { friend, point } of friends) {
                let marker = markers.get(friend.userId);
                if (!marker) {
                  const element = document.createElement('div');
                  element.className = 'big-map-friend';
                  const name = document.createElement('span');
                  name.className = 'big-map-friend-name';
                  element.append(name);
                  marker = new libre.Marker({ element }).setLngLat(point).addTo(map);
                  markers.set(friend.userId, marker);
                }
                marker.getElement().style.setProperty('--friend-color', friendColor(friend));
                // Nicknames come from peers; never parse them as markup.
                const name = marker.getElement().querySelector('.big-map-friend-name');
                if (name) name.textContent = friend.nickname;
                marker.setLngLat(point);
              }
            };
            paint.current();
            const points = [selfPosition(), ...located().map(({ point }) => point)];
            if (points.length > 1) {
              const bounds = new libre.LngLatBounds(points[0], points[0]);
              points.forEach((point) => bounds.extend(point));
              map.fitBounds(bounds, { padding: 80, maxZoom: 14, duration: 0 });
            }
            timer = setInterval(() => paint.current?.(), 200);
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
      paint.current = undefined;
      fly.current = undefined;
      flyQuest.current = undefined;
      markers.forEach((marker) => marker.remove());
      self?.remove();
      clearQuestMarks?.();
      map?.remove();
      release?.();
    };
  }, [context]);

  return (
    <div className="poi-backdrop big-map-backdrop">
      <div
        ref={dialog}
        className="hud-panel big-map"
        role="dialog"
        aria-modal="true"
        aria-label={t('hud.bigMap')}
        data-testid="big-map"
        data-big-map-status={status}
      >
        <header className="poi-heading">
          <h2>🗺️ {t('hud.bigMap')}</h2>
          <button className="poi-button big-map-close" aria-label={t('poi.close')} onClick={close}>
            ✕
          </button>
        </header>
        <div className="big-map-body">
          <div className="big-map-surface">
            <div ref={container} className="big-map-canvas" />
            {status !== 'ready' && (
              <p className="big-map-message" role="status">
                {t(status === 'error' ? 'hud.mapError' : 'hud.mapLoading')}
              </p>
            )}
          </div>
          <aside>
            <p>★ {t('questUi.target')}</p>
            <p>! {t('questUi.offerMark')}</p>
            {targets.length > 0 && (
              <ul>
                {targets.map((target) => (
                  <li key={target.id}>
                    <button
                      className="poi-button"
                      disabled={status !== 'ready'}
                      onClick={() => flyQuest.current?.(target.coordinates)}
                    >
                      ★ {t(`quest.${target.id}.title` as MessageKey)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <h3>{t('hud.mapFriends')}</h3>
            <p>
              <span className="big-map-self-key" /> {t('hud.mapSelf')}
            </p>
            <ul>
              {friends.map((friend) => (
                <li key={friend.userId}>
                  <button className="poi-button" onClick={() => fly.current?.(friend.userId)}>
                    <span style={{ color: friendColor(friend) }}>●</span> {friend.nickname} ·{' '}
                    {(friend.motion.distM / 1000).toFixed(1)} {t('world.km')}
                  </button>
                </li>
              ))}
            </ul>
            {friends.length === 0 && <p>{t('hud.mapNoFriends')}</p>}
          </aside>
        </div>
        <footer>{t('world.attribution')}</footer>
      </div>
    </div>
  );
}
