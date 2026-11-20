import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { difficulties } from '@phuot/content';
import type { DifficultyId } from '@phuot/shared';
import type { createRoomStore } from '../net/room-store';
import { t } from '../i18n';
import { ChatPanel } from '../hud/ChatPanel';
import { getChatStore } from '../net/room-client';

type Store = ReturnType<typeof createRoomStore>;
export function GroupBanner({ store }: { store: Store }) {
  const { room, members, leave, status } = useStore(store);
  if (!room) return null;
  return (
    <div className="group-banner" data-testid="group-banner">
      <strong>
        {t('group.banner').replace('{code}', room.code).replace('{count}', String(members.length))}
      </strong>
      <button
        className="poi-button"
        disabled={status === 'busy'}
        onClick={async () => {
          await leave();
          window.location.reload();
        }}
      >
        {t('group.leave')}
      </button>
    </div>
  );
}
export function GroupLobby({ store, onBack }: { store: Store; onBack: () => void }) {
  const state = useStore(store);
  const [nickname, setNickname] = useState(() => {
    try {
      return localStorage.getItem('phuot-chibi:nickname') ?? '';
    } catch {
      return '';
    }
  });
  const [code, setCode] = useState('');
  const [difficulty, setDifficulty] = useState<DifficultyId>('phuot');
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
  }, [state.room?.code]);
  // Allocate chat only after joining a lobby, never on the solo/entry screen.
  const chat = state.status === 'lobby' ? getChatStore() : undefined;
  const busy = state.status === 'busy';
  const remember = () => {
    try {
      localStorage.setItem('phuot-chibi:nickname', nickname);
    } catch {
      /* Storage is optional. */
    }
  };
  return (
    <div className="prep-body group-lobby" aria-busy={busy}>
      <header>
        <span aria-hidden="true" className="group-mascot">
          🛵 🌼 🛵
        </span>
        <h2 id="prep-title" ref={title} tabIndex={-1}>
          {t(state.room ? 'group.lobby' : 'group.title')}
        </h2>
        <p>{t(state.room ? 'group.share' : 'group.subtitle')}</p>
      </header>
      {state.room ? (
        <>
          <div className="group-code-card">
            <span>{t('group.code')}</span>
            <strong className="group-code" data-testid="room-code">
              {state.room.code}
            </strong>
            {!state.hostLeft && (
              <button
                className="poi-button"
                disabled={busy}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(state.room!.code);
                    setCopied(true);
                    setCopyFailed(false);
                  } catch {
                    setCopyFailed(true);
                  }
                }}
              >
                {t(copied ? 'group.copied' : 'group.copy')}
              </button>
            )}
            {copyFailed && <p role="status">{t('group.copyFailed')}</p>}
            <p>
              {t('prep.step1')} · <b>{t(`prep.${state.room.difficultyId}`)}</b>
            </p>
          </div>
          <h3 data-testid="member-count">
            {t('group.count').replace('{count}', String(state.members.length))}
          </h3>
          <ol className="group-members">
            {state.members.map((member) => (
              <li key={member.userId}>
                <span aria-hidden="true" className="group-avatar">
                  {member.isHost ? '👑' : '🌻'}
                </span>
                <strong>{member.nickname}</strong>
                <span>
                  {[
                    member.isHost && t('group.host'),
                    member.userId === state.userId && t('group.you'),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </li>
            ))}
          </ol>
          {chat && <ChatPanel store={chat} variant="lobby" />}
          {state.hostLeft ? (
            <p role="alert">{t('group.hostLeft')}</p>
          ) : state.userId === state.room.hostId ? (
            <button
              className="poi-button prep-primary group-start"
              disabled={busy}
              onClick={() => void state.start()}
            >
              {t('group.start')}
            </button>
          ) : (
            <p className="group-wait" role="status">
              {t('group.waitHost')}
            </p>
          )}
          <button
            className="poi-button"
            disabled={busy}
            onClick={async () => {
              await state.leave();
              onBack();
            }}
          >
            {t('group.leave')}
          </button>
        </>
      ) : (
        <>
          <label className="group-nickname">
            {t('group.nickname')}
            <input
              maxLength={16}
              value={nickname}
              disabled={busy}
              autoComplete="nickname"
              onChange={(event) => setNickname(event.target.value)}
            />
          </label>
          <div className="group-options">
            <article className="prep-card">
              <h3>{t('group.create')}</h3>
              <fieldset disabled={busy}>
                <legend>{t('prep.step1')}</legend>
                <div className="group-difficulties">
                  {Object.values(difficulties).map((d) => (
                    <button
                      key={d.id}
                      className="poi-button"
                      aria-pressed={difficulty === d.id}
                      onClick={() => setDifficulty(d.id)}
                    >
                      {t(`prep.${d.id}`)}
                    </button>
                  ))}
                </div>
              </fieldset>
              <button
                className="poi-button prep-primary"
                disabled={busy}
                onClick={() => {
                  remember();
                  void state.create(nickname, difficulty);
                }}
              >
                {t('group.create')}
              </button>
            </article>
            <article className="prep-card">
              <h3>{t('group.join')}</h3>
              <label>
                {t('group.code')}
                <input
                  className="group-code-input"
                  maxLength={6}
                  autoComplete="off"
                  spellCheck={false}
                  value={code}
                  disabled={busy}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                />
              </label>
              <button
                className="poi-button prep-primary"
                disabled={busy}
                onClick={() => {
                  remember();
                  void state.join(nickname, code);
                }}
              >
                {t('group.join')}
              </button>
            </article>
          </div>
          <button className="poi-button" disabled={busy} onClick={onBack}>
            {t('group.back')}
          </button>
        </>
      )}
      {busy && <p role="status">{t('group.busy')}</p>}
      {state.error && (
        <p className="prep-error" role="alert">
          {t(`group.error.${state.error}`)}
        </p>
      )}
    </div>
  );
}
