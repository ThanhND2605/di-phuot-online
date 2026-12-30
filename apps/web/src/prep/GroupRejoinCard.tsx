import { useState } from 'react';
import { useStore } from 'zustand';
import { timeOfDay, type GroupSave } from '@phuot/shared';
import { t, type MessageKey } from '../i18n';
import { clearGroupSave, loadGroupSave } from '../lib/group-save-storage';
import type { createRoomStore } from '../net/room-store';
import { Icon } from '../ui/icons';
import './group-lobby.css';

type Store = ReturnType<typeof createRoomStore>;
export function GroupRejoinCard({
  store,
  onRejoin,
}: {
  store: Store;
  onRejoin: (
    groupSave: GroupSave,
    nickname: string,
  ) => Promise<'success' | 'unavailable' | undefined>;
}) {
  const state = useStore(store);
  const [saved, setSaved] = useState(() => {
    const result = loadGroupSave();
    return result.ok && !result.groupSave.save.stats.finished ? result.groupSave : null;
  });
  const [nickname, setNickname] = useState(() => {
    try {
      return localStorage.getItem('phuot-chibi:nickname') ?? '';
    } catch {
      return '';
    }
  });
  const [reason, setReason] = useState<MessageKey>();
  if (!saved || state.room) return null;
  const busy = state.status === 'busy';
  const { day, hour, minute } = timeOfDay(saved.save.sim.clockMin);
  const error =
    reason ??
    (state.error
      ? state.error === 'notFound'
        ? 'group.rejoinNotFound'
        : (`group.error.${state.error}` as const)
      : undefined);
  return (
    <div className="prep-body group-rejoin">
      <article className="prep-card" data-testid="group-rejoin-card" aria-busy={busy}>
        <h3>
          <Icon name="group" size={30} />
          {t('group.rejoinTitle').replace('{code}', saved.roomCode)}
        </h3>
        <p>
          {t('world.km')} {(saved.save.ride.distM / 1000).toFixed(1)} ·{' '}
          {t('prep.savedTime')
            .replace('{day}', String(day + 1))
            .replace('{hour}', String(hour).padStart(2, '0'))
            .replace('{minute}', String(minute).padStart(2, '0'))}
        </p>
        <label className="group-nickname">
          {t('group.nickname')}
          <input
            maxLength={16}
            autoComplete="nickname"
            value={nickname}
            disabled={busy}
            onChange={(event) => setNickname(event.target.value)}
          />
        </label>
        <div className="group-rejoin-actions">
          <button
            className="poi-button prep-primary"
            disabled={busy}
            onClick={async () => {
              setReason(undefined);
              try {
                localStorage.setItem('phuot-chibi:nickname', nickname);
              } catch {
                // Remembering a name is optional when browser storage is unavailable.
              }
              if ((await onRejoin(saved, nickname)) === 'unavailable')
                setReason('prep.resumeUnavailable');
            }}
          >
            {t('group.rejoin')}
          </button>
          <button
            className="poi-button"
            disabled={busy}
            onClick={() => {
              if (clearGroupSave()) setSaved(null);
              else setReason('group.discardFailed');
            }}
          >
            {t('group.discard')}
          </button>
        </div>
        {busy && <p role="status">{t('group.busy')}</p>}
        {error && (
          <p className="prep-error" role="alert">
            {t(error)}
          </p>
        )}
      </article>
    </div>
  );
}
