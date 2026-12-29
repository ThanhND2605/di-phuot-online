import { t } from '../i18n';
import { getWaveClient } from '../ride/wave-client';
import { SignalButton } from './SignalButton';

const limitedUntil = () => getWaveClient().limitedUntil();
const wave = () => void getWaveClient().send();

export function WaveButton() {
  return (
    <SignalButton
      icon="wave"
      letter="V"
      label={t('hud.wave')}
      className="wave-entry"
      limitedUntil={limitedUntil}
      send={wave}
    />
  );
}
