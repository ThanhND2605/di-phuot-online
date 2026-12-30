import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { roadSign, stripHeights, stripWindow } from '@phuot/shared';
import type { NetworkSegment, RoadNetwork, StripWindow } from '@phuot/shared';
import type { SimSession } from '../ride/sim-session';
import { useGameStore } from '../state/game-store';
import { t } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { placeName } from '../i18n/place-name';
import { Icon } from '../ui/icons';
import { clearLabels, signDistance, stripShape, STRIP_WIDTH } from './road-ahead-view';

interface Roads {
  session: SimSession;
  network: RoadNetwork;
  mainId: string;
}

/** The roads of this ride; a road that came without a network is one of its own. */
function useRoads(): Roads | undefined {
  const session = useGameStore((s) => s?.session);
  return useMemo(() => {
    if (!session) return undefined;
    const { route, content } = session;
    return {
      session,
      network: content.network ?? { ...route, segments: [route], junctions: [] },
      mainId: content.trip?.mainSegmentId ?? route.id,
    };
  }, [session]);
}

/** The road sign: the next place on the way the bike faces, and how far it still is. */
export const RoadSign = memo(function RoadSign() {
  const locale = useLocale();
  const roads = useRoads();
  // One string: the ride publishes ten times a second, the sign changes every hundred metres.
  const shown = useGameStore((s) => {
    const sign = s && roads && roadSign(roads.network, roads.session.rideState, roads.mainId);
    return sign ? `${sign.stop.id} ${signDistance(sign.distM, locale)}` : '';
  });
  const [id = '', ...distance] = shown.split(' ');
  const stop = useMemo(
    () => roads?.network.segments.flatMap((segment) => segment.stops).find((s) => s.id === id),
    [roads, id],
  );
  if (!stop) return null;
  return (
    <p className="hud-sign" data-testid="road-sign">
      <Icon name="arrow-up" label={t('hud.signAhead', locale)} />
      <b>{placeName(stop, locale)}</b> <strong>{distance.join(' ')}</strong>
    </p>
  );
});

type Strip = Pick<StripWindow, 'fromM' | 'toM' | 'stops'> & {
  segment: NetworkSegment;
  shape: ReturnType<typeof stripShape>;
};

/**
 * The heights from the last place over the next one to the one after it, with the bike on them.
 * React draws it once for every stretch of road; between two places only the bike is moved, and
 * that goes straight to the element.
 */
export const HeightStrip = memo(function HeightStrip() {
  const locale = useLocale();
  const roads = useRoads();
  const root = useRef<HTMLDivElement>(null);
  const [strip, setStrip] = useState<Strip>();
  useEffect(() => {
    if (!roads) return;
    let drawn: Strip | undefined;
    const update = () => {
      const { segmentId, distM, dir } = roads.session.rideState;
      const segment = roads.network.segments.find((entry) => entry.id === segmentId);
      if (!segment) return;
      const now = stripWindow(segment, distM, dir);
      if (drawn?.segment !== segment || drawn.fromM !== now.fromM || drawn.toM !== now.toM) {
        drawn = {
          segment,
          fromM: now.fromM,
          toM: now.toM,
          stops: now.stops,
          shape: stripShape((count) => stripHeights(segment, now, count)),
        };
        setStrip(drawn);
      }
      root.current?.style.setProperty('--at', now.rider.toFixed(4));
      root.current?.style.setProperty('--level', `${drawn.shape.yAt(now.rider).toFixed(1)}px`);
    };
    update();
    return useGameStore.subscribe(update);
  }, [roads]);
  const box = `0 0 ${STRIP_WIDTH} 40`;
  return (
    <div
      ref={root}
      className="hud-strip"
      data-testid="height-strip"
      role="img"
      aria-label={t('hud.heights', locale)}
    >
      {strip && (
        <div className="hud-strip-road">
          <svg viewBox={box} preserveAspectRatio="none" aria-hidden="true">
            <path className="strip-land" d={strip.shape.land} />
          </svg>
          <svg className="strip-done" viewBox={box} preserveAspectRatio="none" aria-hidden="true">
            <path d={strip.shape.land} />
          </svg>
          <svg viewBox={box} preserveAspectRatio="none" aria-hidden="true">
            <path className="strip-line" d={strip.shape.line} />
          </svg>
          <i className="strip-bike" />
          <StripLabels
            names={strip.stops.map(({ stop, at }) => ({
              id: stop.id,
              name: placeName(stop, locale),
              at,
            }))}
          />
        </div>
      )}
    </div>
  );
});

function StripLabels({ names }: { names: { id: string; name: string; at: number }[] }) {
  const row = useRef<HTMLDivElement>(null);
  const key = names.map(({ id, name, at }) => `${id} ${name} ${at}`).join('|');
  useLayoutEffect(() => {
    const line = row.current;
    if (!line) return;
    const place = () => {
      const labels = Array.from(line.children) as HTMLElement[];
      const spots = clearLabels(
        labels.map((label) => ({ at: Number(label.dataset.at), width: label.offsetWidth })),
        line.clientWidth,
      );
      labels.forEach((label, index) => {
        const left = spots[index];
        label.style.visibility = left === undefined ? 'hidden' : '';
        label.style.left = `${left ?? 0}px`;
      });
    };
    place();
    // The names also change their width by themselves, when the web font arrives.
    const watch = new ResizeObserver(place);
    watch.observe(line);
    for (const label of line.children) watch.observe(label);
    return () => watch.disconnect();
  }, [key]);
  return (
    <div ref={row} className="strip-names">
      {names.map(({ id, name, at }) => (
        <span key={id} data-at={at}>
          {name}
        </span>
      ))}
    </div>
  );
}
