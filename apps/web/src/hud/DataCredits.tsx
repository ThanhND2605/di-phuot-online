import { t } from '../i18n';

export function DataCredits() {
  return (
    <div className="hud-credits">
      <span>{t('world.attribution')}</span>
      <button
        type="button"
        className="poi-button hud-credits-toggle"
        popoverTarget="hud-data-credits"
      >
        {t('credits.title')}
      </button>
      <section
        id="hud-data-credits"
        popover="auto"
        className="hud-panel hud-credits-popover"
        aria-labelledby="hud-data-credits-title"
      >
        <strong id="hud-data-credits-title">{t('credits.title')}</strong>
        <p>
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('world.attribution')}
          </a>
        </p>
        <p>
          <a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">
            {t('credits.openFreeMap')}
          </a>
          {' / '}
          <a href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer">
            {t('credits.openMapTiles')}
          </a>
        </p>
        <p>
          <a
            href="https://registry.opendata.aws/terrain-tiles/"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('credits.elevation')}
          </a>
          {'; '}
          {t('credits.usgs')}
          {'; '}
          {t('credits.noaa')}{' '}
          <a
            href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('credits.terrainSources')}
          </a>
        </p>
        <p>
          <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">
            {t('credits.weather')}
          </a>
          {' · '}
          <a
            href="https://creativecommons.org/licenses/by/4.0/"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('credits.ccBy')}
          </a>
        </p>
        <p>
          <a
            href={`${import.meta.env.BASE_URL}third-party-notices.txt`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('credits.licenses')}
          </a>
        </p>
      </section>
    </div>
  );
}
