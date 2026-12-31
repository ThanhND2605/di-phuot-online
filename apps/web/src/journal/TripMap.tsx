import { t } from '../i18n';
import { getLocale } from '../i18n/locale-store';
import type { JournalView } from './journal-view';

export function TripMap({ view, replay }: { view: JournalView; replay: number }) {
  return (
    <>
      <div className="journal-map">
        <p className="journal-sr-only" id="journal-map-description">
          {t('journal.mapDescription')} {view.stops.map((s) => s.text).join('; ')}.
          {view.coverage === 'none'
            ? t('journal.noJournal')
            : view.coverage === 'partial'
              ? t('journal.partial')
              : ''}
        </p>
        <svg viewBox="0 0 332 416" aria-hidden="true" data-testid="journal-map">
          <g className="journal-roads">
            {view.roads.map((p) => (
              <path key={p.id} d={p.d} />
            ))}
          </g>
          <g className="journal-route-glow">
            {view.ridden.map((p, i) => (
              <path key={i} d={p.d} />
            ))}
          </g>
          <g key={replay} className="journal-route" data-replay={replay}>
            {(replay ? view.replay : view.ridden).map((p, i) => (
              <path
                key={i}
                d={p.d}
                pathLength={1}
                className={replay ? 'journal-replay-path' : undefined}
                style={
                  'duration' in p
                    ? { animationDuration: `${p.duration}s`, animationDelay: `${p.delay}s` }
                    : undefined
                }
              />
            ))}
          </g>
          {view.stops.map((s) => (
            <g
              key={s.id}
              className={s.visited ? 'journal-stop' : 'journal-stop journal-stop-future'}
            >
              <circle cx={s.point.x} cy={s.point.y} r="4.5" />
              <rect
                x={s.box.x}
                y={s.box.y}
                width={s.box.width}
                height={s.box.height}
                rx="4"
                className="journal-label-paper"
              />
              <text x={s.box.x + 3} y={s.box.y + 16}>
                {s.lines.map((line, i) => (
                  <tspan key={i} x={s.box.x + 3} dy={i ? 21 : 0}>
                    {line}
                  </tspan>
                ))}
              </text>
            </g>
          ))}
          {view.pin && (
            <g className="journal-pin" transform={`translate(${view.pin.x} ${view.pin.y})`}>
              <path d="M0 0C-10-13-13-20-13-28a13 13 0 0 1 26 0C13-20 10-13 0 0Z" />
              <circle cy="-28" r="4.5" />
            </g>
          )}
        </svg>
      </div>
      {view.profile.length > 0 && (
        <div className="journal-profile" data-testid="journal-profile">
          <svg viewBox="0 0 508 56" aria-hidden="true">
            {view.profile.map((p, i) => (
              <g key={i}>
                <path className="journal-profile-fill" d={p.area} />
                <path className="journal-profile-line" d={p.d} />
              </g>
            ))}
            {view.high && (
              <g className="journal-peak">
                <circle cx={view.high.x} cy={view.high.y} r="4.5" />
                <text
                  x={Math.min(504, Math.max(4, view.high.x + (view.high.x > 340 ? -10 : 10)))}
                  y={view.high.y - 6}
                  textAnchor={view.high.x > 340 ? 'end' : 'start'}
                >
                  {t('journal.highest').replace(
                    '{n}',
                    view.high.elevM.toLocaleString(getLocale() === 'vi' ? 'vi-VN' : 'en-US'),
                  )}
                </text>
              </g>
            )}
          </svg>
          <span className="journal-sr-only">
            {view.high && t('journal.highest').replace('{n}', String(view.high.elevM))}
          </span>
        </div>
      )}
    </>
  );
}
