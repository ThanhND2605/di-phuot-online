import { t } from '../i18n';

export interface WorldStats {
  fps: number;
  km: number;
  roads: number;
  tiles: number;
  ready: boolean;
  failed: boolean;
}
export function FpsMeter({ stats, rideSpeedKmh }: { stats: WorldStats; rideSpeedKmh?: number }) {
  const riding = rideSpeedKmh !== undefined;
  const readyKey = riding ? (rideSpeedKmh > 0 ? 'ride.ready' : 'ride.stopped') : 'world.ready';
  return (
    <aside className="absolute right-5 top-5 rounded-2xl bg-white/85 px-5 py-4 text-sm text-slate-700 shadow-sm tabular-nums">
      <div>
        {t('world.fps')}: <span data-testid="fps">{stats.fps}</span>
      </div>
      <div>
        <span data-testid="km">{stats.km.toFixed(2)}</span> {t('world.km')}
      </div>
      {riding && (
        <div>
          {rideSpeedKmh} {t('ride.speedUnit')}
        </div>
      )}
      <div>
        {t('world.roads')}: {stats.roads} · {t('world.tiles')}: {stats.tiles}
      </div>
      <div role="status">
        {t(stats.failed ? 'world.error' : stats.ready ? readyKey : 'app.loading')}
      </div>
      <div className="mt-2 text-xs">{t(riding ? 'ride.controls' : 'world.controls')}</div>
    </aside>
  );
}
