import { useMemo, useState } from 'react';
import { haGiangNetwork } from '@phuot/content';
import type { FinishedTrip } from '@phuot/shared';
import { t, type MessageKey } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { Icon } from '../ui/icons';
import { journalView, type JournalPlace } from './journal-view';
import { TripMap } from './TripMap';

const stopKeys: Record<string, MessageKey> = {
  'tp-ha-giang': 'journal.haGiang',
  'cong-troi-quan-ba': 'journal.quanBa',
  'yen-minh': 'journal.yenMinh',
  'pho-co-dong-van': 'journal.dongVan',
  'ma-pi-leng': 'journal.maPiLeng',
  'meo-vac': 'journal.meoVac',
  'cot-co-lung-cu': 'journal.lungCu',
  'du-gia': 'journal.duGia',
};
const titleKeys: Record<string, MessageKey> = { 'shuttlecock-ace': 'minigame.shuttlecock.ace' };
const dayKeys: MessageKey[] = [
  'journal.day1',
  'journal.day2',
  'journal.day3',
  'journal.day4',
  'journal.day5',
  'journal.day6',
  'journal.day7',
  'journal.day8',
  'journal.day9',
  'journal.day10',
];

export function LeftPage({ trip }: { trip: FinishedTrip }) {
  const locale = useLocale();
  const [replay, setReplay] = useState(0);
  const view = useMemo(() => {
    const base = journalView(trip, haGiangNetwork);
    const labels = Object.fromEntries(
      base.stops.map((s) => [
        s.id,
        `${t(stopKeys[s.id]!, locale)}${s.visited || base.coverage === 'none' ? '' : t('journal.forLater', locale)}`,
      ]),
    );
    return journalView(trip, haGiangNetwork, labels);
  }, [trip, locale]);
  const { summary, falls } = view;
  const duration = (h: number, m: number) =>
    t('summary.hoursMinutes').replace('{h}', String(h)).replace('{m}', String(m));
  const gameTime =
    (summary.days ? `${t('summary.days').replace('{n}', String(summary.days))} ` : '') +
    duration(summary.hours, summary.minutes);
  const playTime =
    summary.playMinutes >= 60
      ? duration(Math.floor(summary.playMinutes / 60), summary.playMinutes % 60)
      : t('summary.minutes').replace('{n}', String(summary.playMinutes));
  const placeName = (place: JournalPlace | undefined) =>
    !place
      ? t('journal.onTheRoad')
      : place.stopId && stopKeys[place.stopId]
        ? t(stopKeys[place.stopId]!)
        : (place.name ??
          t('journal.atKm').replace(
            '{km}',
            (place.distM / 1000).toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US', {
              maximumFractionDigits: 1,
            }),
          ));
  const titles = trip.titles.flatMap((id) => (titleKeys[id] ? [t(titleKeys[id]!)] : []));
  const metrics = [
    ['game', 'summary.gameTime', gameTime],
    ['play', 'summary.playTime', playTime],
    ['breakdowns', 'summary.breakdowns', String(summary.breakdowns)],
    [
      'money',
      'summary.money',
      `${summary.moneyVnd.toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US')} ${t('poi.currency')}`,
    ],
  ] as const;
  return (
    <section
      className="journal-left journal-page"
      aria-labelledby="journal-trip-name"
      aria-describedby="journal-map-description"
    >
      <header className="journal-heading">
        <h2 id="summary-title">
          {t(
            trip.endedByCliff
              ? 'summary.cliffTitle'
              : trip.stats.finishKind === 'loop'
                ? 'summary.titleLoop'
                : trip.stranded
                  ? 'summary.titleStranded'
                  : 'summary.title',
          )}
        </h2>
        <h3 id="journal-trip-name">
          {t('journal.tripName').replace(
            '{days}',
            view.days <= 10
              ? t(dayKeys[view.days - 1]!)
              : t('journal.dayNumber').replace('{n}', String(view.days)),
          )}
        </h3>
        <p className="journal-season">
          {trip.seasonId ? t(`season.${trip.seasonId}.name`) : t('journal.seasonUnknown')}
          {trip.group ? t('journal.withFriends') : ''}
        </p>
      </header>
      <div className="journal-main">
        <div className="journal-numbers">
          <div>
            <strong data-testid="summary-distance">
              {summary.distanceKm.toLocaleString('vi-VN', {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              })}{' '}
              {t('world.km')}
            </strong>
            <p>
              {t(
                view.coverage === 'partial'
                  ? 'journal.recordedRoute'
                  : view.origin.stopId && view.origin.stopId === view.end?.stopId
                    ? trip.stats.finishKind === 'loop'
                      ? 'journal.fullCircle'
                      : 'journal.around'
                    : 'journal.route',
              )
                .replace('{from}', placeName(view.origin))
                .replace('{to}', placeName(view.end))}
            </p>
          </div>
          <div>
            <strong>
              {t('journal.people').replace('{n}', String(trip.helpedQuestIds.length))}
            </strong>
            <p>{t(trip.helpedQuestIds.length ? 'journal.helped' : 'journal.helpedZero')}</p>
          </div>
          <div data-testid="journal-falls">
            <strong className={falls ? undefined : 'journal-breakdown-number'}>
              {falls?.atLeast && <span className="journal-at-least">{t('journal.atLeast')}</span>}
              {falls
                ? t('journal.falls').replace('{n}', String(falls.count))
                : t('journal.breakdowns').replace('{n}', String(summary.breakdowns))}
            </strong>
            <p>
              {falls
                ? falls.worst
                  ? t('journal.worstFall')
                      .replace('{place}', placeName(falls.worst))
                      .replace('{kind}', t(`journal.fall.${falls.worst.kind}`))
                  : t(falls.count ? 'journal.fallsGentle' : 'journal.fallsZero')
                : t(summary.breakdowns ? 'journal.repairs' : 'journal.bikeWell')}
            </p>
          </div>
          {view.ridden.length > 0 && (
            <button
              type="button"
              className="journal-replay"
              onClick={() => setReplay((n) => n + 1)}
            >
              <Icon name="replay" size={18} />
              {t('journal.replay')}
            </button>
          )}
        </div>
        <TripMap view={view} replay={replay} />
      </div>
      <div className="journal-smallprint">
        <p id="summary-welcome">
          {t(trip.endedByCliff ? 'summary.cliffReason' : 'summary.welcome')}
        </p>
        {view.coverage === 'none' && <p>{t('journal.noJournal')}</p>}
        {view.coverage === 'partial' && <p>{t('journal.partial')}</p>}
        <dl className="journal-legacy">
          {metrics.map(([id, key, value]) => (
            <div key={id}>
              <dt>{t(key)}: </dt>
              <dd data-testid={`summary-${id}`}>{value}</dd>
            </div>
          ))}
        </dl>
        {titles.length > 0 && (
          <p className="summary-titles" data-testid="summary-titles">
            <Icon name="shuttlecock" size={18} /> {t('summary.titles')} {titles.join(', ')}
          </p>
        )}
      </div>
    </section>
  );
}
