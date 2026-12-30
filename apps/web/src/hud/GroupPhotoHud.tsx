import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { countdownSeconds } from '@phuot/shared';
import { t } from '../i18n';
import { currentGroupPhoto, getGroupRideSync, getRoomStore } from '../net/room-client';
import { useGameStore } from '../state/game-store';
import { Icon } from '../ui/icons';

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
  const [view, setView] = useState({
    seconds: 0,
    cooling: false,
    notice: '',
    phase: 'idle',
    ready: false,
    readyCount: '0/0',
  });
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
      const phase = state?.phase.kind ?? 'idle';
      const ready = state?.ready ?? false;
      const readyCount = `${state?.readyCount?.ready ?? 0}/${state?.readyCount?.total ?? 0}`;
      setView((previous) =>
        previous.seconds === seconds &&
        previous.cooling === cooling &&
        previous.notice === notice &&
        previous.phase === phase &&
        previous.ready === ready &&
        previous.readyCount === readyCount
          ? previous
          : { seconds, cooling, notice, phase, ready, readyCount },
      );
      timer = setTimeout(update, state?.countdown ? 50 : 200);
    };
    update();
    return () => clearTimeout(timer);
  }, [room, started]);
  return (
    <>
      {started && (
        <div data-group-photo-phase={view.phase} data-group-photo-ready={String(view.ready)}>
          {available && (host || view.phase !== 'idle') && (
            <div
              className={`hud-panel group-photo-entry${photo ? ' group-photo-in-mode' : ''}`}
              data-idle={view.phase === 'idle'}
            >
              {host ? (
                <>
                  <button
                    className="poi-button"
                    data-ready-count={view.readyCount}
                    aria-label={
                      view.phase === 'idle'
                        ? t('groupPhoto.start')
                        : t('groupPhoto.shoot').replace('{count}', view.readyCount)
                    }
                    disabled={view.cooling || view.phase === 'countdown'}
                    title={
                      view.phase === 'countdown'
                        ? t('groupPhoto.pose')
                        : view.cooling
                          ? t('groupPhoto.cooldown')
                          : undefined
                    }
                    onClick={() =>
                      void (view.phase === 'posing'
                        ? currentGroupPhoto()?.shoot()
                        : currentGroupPhoto()?.open())
                    }
                  >
                    <Icon name="camera" size={22} />
                    <span>
                      {view.phase === 'idle'
                        ? t('groupPhoto.startShort')
                        : t('groupPhoto.shootShort').replace('{count}', view.readyCount)}
                    </span>
                  </button>
                  {view.phase === 'posing' && (
                    <button
                      className="poi-button"
                      onClick={() => void currentGroupPhoto()?.cancel()}
                    >
                      {t('groupPhoto.cancel')}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <p>{t('groupPhoto.readyHint')}</p>
                  <button
                    className="poi-button"
                    disabled={view.phase === 'countdown'}
                    onClick={() => currentGroupPhoto()?.setReady(!view.ready)}
                  >
                    {t(view.ready ? 'groupPhoto.unready' : 'groupPhoto.ready')}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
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
