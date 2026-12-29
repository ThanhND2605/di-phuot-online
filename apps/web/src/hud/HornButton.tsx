import { t } from '../i18n';
import { getHornClient } from '../net/room-client';
import { SignalButton } from './SignalButton';

const limitedUntil = () => getHornClient().limitedUntil();
const honk = () => void getHornClient().honk();

export function HornButton() {
  return (
    <SignalButton
      icon="horn"
      letter="H"
      label={t('hud.honk')}
      className="horn-entry"
      limitedUntil={limitedUntil}
      send={honk}
    />
  );
}
