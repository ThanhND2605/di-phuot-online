import { t } from '../i18n';

export interface WorldStats {
  fps: number;
  km: number;
  roads: number;
  tiles: number;
  ready: boolean;
  failed: boolean;
}
export function FpsMeter({ stats }: { stats: WorldStats }) {
  return (
    <span className="hud-debug">
      {t('world.fps')} <span data-testid="fps">{stats.fps}</span> · {t('world.roads')} {stats.roads}{' '}
      · {t('world.tiles')} {stats.tiles}
    </span>
  );
}
