import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { countdownSeconds } from '@phuot/shared';
import { t } from '../i18n';
import { currentGroupPhoto, getGroupRideSync, getRoomStore } from '../net/room-client';
import { useGameStore } from '../state/game-store';

export function GroupPhotoHud({ room }: { room: NonNullable<ReturnType<typeof getRoomStore>> }) {
  const host = useStore(
    room,
    (s) => s.status === 'started' && Boolean(s.userId && s.userId === s.room?.hostId),
  );
  const started = useStore(room, (s) => s.status === 'started');
  const available = useGameStore((s) =>
    Boolean(
      s?.session.group && !s.preparing && !s.menu && !s.event && !s.backpack && !s.session.finished,
    ),
  );
  const photo = useGameStore((s) => Boolean(s?.session.photo));
  const [view, setView] = useState({ seconds: 0, cooling: false, notice: '' });
  useEffect(() => {
    if (!started) return;
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      // World owns the controller and its tick. Poll without publishing unchanged idle state.
      const state = currentGroupPhoto()?.getState();
      const now = Date.now();
      const seconds = state?.countdown ? countdownSeconds(state.countdown.startedAtMs, now) : 0;
      const cooling = now < (state?.cooldownUntilMs ?? 0);
      const hostId = room.getState().room?.hostId;
      const hostKm = getGroupRideSync()
        ?.friends()
        .find((friend) => friend.userId === hostId)?.motion.distM;
      const notice = state?.notice
        ? t(`groupPhoto.${state.notice}`).replace(
            '{km}',
            hostKm === undefined ? '—' : (hostKm / 1000).toFixed(1),
          )
        : '';
      setView((previous) =>
        previous.seconds === seconds && previous.cooling === cooling && previous.notice === notice
          ? previous
          : { seconds, cooling, notice },
      );
      timer = setTimeout(update, state?.countdown ? 50 : 200);
    };
    update();
    return () => clearTimeout(timer);
  }, [room, started]);
  return (
    <>
      {started && host && available && (
        <button
          className={`hud-panel poi-button group-photo-entry${photo ? ' group-photo-in-mode' : ''}`}
          disabled={view.cooling || view.seconds > 0}
          title={
            view.seconds > 0
              ? t('groupPhoto.pose')
              : view.cooling
                ? t('groupPhoto.cooldown')
                : undefined
          }
          onClick={() => void currentGroupPhoto()?.start()}
        >
          {t('groupPhoto.start')}
        </button>
      )}
      {started && view.seconds > 0 && (
        <div className="group-photo-countdown" data-photo-countdown={view.seconds} role="status">
          <strong>{view.seconds}</strong>
          <span>{t('groupPhoto.pose')}</span>
        </div>
      )}
      {started && view.notice && (
        <p className="group-photo-notice hud-panel" role="status">
          {view.notice}
        </p>
      )}
    </>
  );
}
