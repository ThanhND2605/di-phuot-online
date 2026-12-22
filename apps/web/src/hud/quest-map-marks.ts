import { poiSegmentId, questMapMarks, type QuestPlace } from '@phuot/shared';
import type * as Libre from 'maplibre-gl';
import { t, type MessageKey } from '../i18n';
import { getLocale, subscribe } from '../i18n/locale-store';
import { useGameStore } from '../state/game-store';
import type { MiniMapData } from './map-shared';

export function questCoordinates(
  place: QuestPlace,
  data: Pick<MiniMapData, 'network' | 'route' | 'pois'>,
): [number, number] | undefined {
  const point =
    place.kind === 'stop'
      ? data.network.segments
          .find((segment) => segment.id === place.segmentId)
          ?.stops.find((stop) => stop.id === place.id)
      : data.pois.find(
          (poi) => poi.id === place.id && poiSegmentId(poi, data.route.id) === place.segmentId,
        );
  return point ? [point.lon, point.lat] : undefined;
}

// Each map owns one subscription; driving publishes do not rebuild quest markers.
export function attachQuestMarks(
  map: Libre.Map,
  libre: typeof Libre,
  data: MiniMapData,
  host: HTMLElement,
) {
  let previous = '';
  let lastLog: unknown;
  let lastSeason: unknown;
  let lastPreparing: unknown;
  let lastLocale: unknown;
  let markers: Libre.Marker[] = [];
  const update = () => {
    const state = useGameStore.getState();
    const locale = getLocale();
    if (
      state?.questLog === lastLog &&
      state?.session.seasonId === lastSeason &&
      state?.preparing === lastPreparing &&
      locale === lastLocale
    )
      return;
    lastLog = state?.questLog;
    lastSeason = state?.session.seasonId;
    lastPreparing = state?.preparing;
    lastLocale = locale;
    const marks =
      state && !state.preparing
        ? questMapMarks(
            state.session.content.quests,
            state.questLog,
            state.session.seasonId,
          ).flatMap((mark) => {
            const coordinates = questCoordinates(mark.place, data);
            return coordinates ? [{ ...mark, coordinates }] : [];
          })
        : [];
    host.dataset.questMarks = marks
      .map((mark) => `${mark.kind}:${mark.place.segmentId}:${mark.place.id}`)
      .join(',');
    const key = JSON.stringify([marks, getLocale()]);
    if (key === previous) return;
    previous = key;
    markers.forEach((marker) => marker.remove());
    markers = marks.map((mark) => {
      const element = document.createElement('span');
      element.className = `quest-map-mark quest-map-${mark.kind}`;
      element.textContent = mark.kind === 'target' ? '★' : '!';
      element.title = mark.questIds.map((id) => t(`quest.${id}.title` as MessageKey)).join(', ');
      return new libre.Marker({ element, anchor: 'bottom', offset: [0, -10] })
        .setLngLat(mark.coordinates)
        .addTo(map);
    });
  };
  const unsubscribe = useGameStore.subscribe(update);
  const locale = subscribe(update);
  update();
  return () => {
    unsubscribe();
    locale();
    markers.forEach((marker) => marker.remove());
  };
}
