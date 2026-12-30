import { Fragment } from 'react';

/**
 * Key hints such as "W Ga · A D Lái". The words stay one sentence in the i18n files and for screen
 * readers; only the single letters at the start of each part are drawn as keys.
 */
export function KeyLine({ text }: { text: string }) {
  return (
    <span className="hud-keys">
      {text.split(' · ').map((part, index) => {
        const words = part.split(' ');
        const keys = words.findIndex((word) => !/^[A-Z]$/.test(word));
        return (
          <Fragment key={part}>
            {index > 0 && <span className="hud-spoken"> · </span>}
            <span className="hud-key-hint">
              {words.slice(0, keys).map((key) => (
                <Fragment key={key}>
                  <kbd>{key}</kbd>{' '}
                </Fragment>
              ))}
              {words.slice(keys).join(' ')}
            </span>
          </Fragment>
        );
      })}
    </span>
  );
}
