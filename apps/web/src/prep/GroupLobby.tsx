import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useStore } from 'zustand';
import { difficulties } from '@phuot/content';
import { SEASON_IDS } from '@phuot/shared';
import type { DifficultyId, SeasonId } from '@phuot/shared';
import type { createRoomStore } from '../net/room-store';
import { t } from '../i18n';
import { ChatPanel } from '../hud/ChatPanel';
import { roomSeasonForClock } from '../net/room-transport';
import { getChatStore, getTandemStore } from '../net/room-client';
import { ChoiceButton, ChoiceInput } from '../ui/Choice';
import { Icon } from '../ui/icons';
import { SeasonIcon } from '../title/season-icons';
import './group-lobby.css';

type Store = ReturnType<typeof createRoomStore>;
// Radio gốc giữ thao tác bàn phím và chỉ cho phép chọn một mùa.
export function SeasonPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: SeasonId;
  onChange: (id: SeasonId) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="season-picker" disabled={disabled}>
      <legend>{t('season.label')}</legend>
      <div className="season-options">
        {SEASON_IDS.map((id) => (
          <ChoiceInput
            className="prep-card season-option"
            key={id}
            type="radio"
            name="season"
            value={id}
            checked={value === id}
            onChange={() => onChange(id)}
          >
            <SeasonIcon id={id} />
            <strong>{t(`season.${id}.name`)}</strong>
            <small>{t(`season.${id}.months`)}</small>
            <p>{t(`season.${id}.description`)}</p>
          </ChoiceInput>
        ))}
      </div>
    </fieldset>
  );
}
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
export function GroupLobby({
  store,
  seasonId,
  onSeasonChange,
  onBack,
}: {
  store: Store;
  seasonId: SeasonId;
  onSeasonChange: (id: SeasonId) => void;
  onBack: () => void;
}) {
  const state = useStore(store);
  const tandem = getTandemStore();
  const pairSession = useSyncExternalStore(
    (notify) => tandem?.subscribe(notify) ?? (() => {}),
    () => tandem?.getState().session,
  );
  const [inviteTo, setInviteTo] = useState<string>();
  const nameOf = (id: string | undefined) =>
    state.members.find((member) => member.userId === id)?.nickname ?? t('group.you');
  const pair = pairSession?.state.kind === 'paired' ? pairSession.state : undefined;
  useEffect(() => {
    if (!tandem) return;
    const timer = setInterval(() => {
      const current = tandem.getState().session.state;
      if (
        current.kind === 'paired' &&
        store?.getState().members.some((m) => m.userId === current.partnerId)
      )
        tandem.getState().dispatch({ type: 'partner-seen' });
    }, 1000);
    return () => clearInterval(timer);
  }, [tandem, store]);
  const incoming = pairSession?.incoming;
  const canInvite = !!tandem && !pair && !pairSession?.outgoing && !incoming && !state.hostLeft;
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
  // Phòng cũ phải dùng cùng múi giờ Việt Nam với transport và phiên chơi.
  const roomSeasonId = state.room?.seasonId ?? roomSeasonForClock(Date.now);
  const remember = () => {
    try {
      localStorage.setItem('phuot-chibi:nickname', nickname);
    } catch {
      /* Storage is optional. */
    }
  };
  return (
    <>
      <header className="prep-head group-head">
        <h2 id="prep-title" ref={title} tabIndex={-1}>
          {t(state.room ? 'group.lobby' : 'group.title')}
        </h2>
        <p>{t(state.room ? 'group.share' : 'group.subtitle')}</p>
      </header>
      <div key={state.room?.code ?? 'entry'} className="prep-scroll group-lobby" aria-busy={busy}>
        <div className="group-content">
          {state.room ? (
            <>
              <div className="group-code-card">
                <span className="group-code-label">
                  <Icon name="group" size={28} />
                  {t('group.code')}
                </span>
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
                <p data-testid="room-season">
                  {t('season.label')} · <b>{t(`season.${roomSeasonId}.name`)}</b>
                  {' · '}
                  {t(`season.${roomSeasonId}.months`)}
                </p>
              </div>
              <h3 data-testid="member-count">
                {t('group.count').replace('{count}', String(state.members.length))}
              </h3>
              <ol className="group-members">
                {state.members.map((member) => (
                  <li key={member.userId}>
                    <span aria-hidden="true" className="group-avatar">
                      <Icon name={member.isHost ? 'crown' : 'flower'} size={26} />
                    </span>
                    <div className="group-member-name">
                      <strong>{member.nickname}</strong>
                      <span>
                        {[
                          member.isHost && t('group.host'),
                          member.userId === state.userId && t('group.you'),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>
                    {member.userId !== state.userId && canInvite && (
                      <button className="poi-button" onClick={() => setInviteTo(member.userId)}>
                        {t('tandem.invite')}
                      </button>
                    )}
                  </li>
                ))}
              </ol>
              {canInvite && inviteTo && state.members.some((m) => m.userId === inviteTo) && (
                <fieldset className="prep-card group-note">
                  <legend>{t('tandem.chooseDriver').replace('{name}', nameOf(inviteTo))}</legend>
                  {[state.userId, inviteTo].map((driverId) => (
                    <button
                      key={driverId}
                      className="poi-button"
                      onClick={() => {
                        if (driverId)
                          tandem?.getState().dispatch({ type: 'invite', to: inviteTo, driverId });
                        setInviteTo(undefined);
                      }}
                    >
                      {t(driverId === state.userId ? 'tandem.meFirst' : 'tandem.youFirst')}
                    </button>
                  ))}
                  <button className="poi-button" onClick={() => setInviteTo(undefined)}>
                    {t('prep.cancelNew')}
                  </button>
                </fieldset>
              )}
              {pairSession?.outgoing && (
                <p role="status">
                  {t('tandem.pending').replace('{name}', nameOf(pairSession.outgoing.peerId))}
                </p>
              )}
              {incoming && (
                <article className="prep-card group-note" data-testid="tandem-invitation">
                  <p role="status">
                    {t('tandem.incoming')
                      .replace('{name}', nameOf(incoming.peerId))
                      .replace('{driver}', nameOf(incoming.driverId))}
                  </p>
                  <button
                    className="poi-button prep-primary"
                    onClick={() => tandem?.getState().dispatch({ type: 'reply', accept: true })}
                  >
                    {t('tandem.accept')}
                  </button>
                  <button
                    className="poi-button"
                    onClick={() => tandem?.getState().dispatch({ type: 'reply', accept: false })}
                  >
                    {t('tandem.decline')}
                  </button>
                </article>
              )}
              {pair && (
                <article className="prep-card group-note" data-testid="tandem-paired">
                  <p role="status">
                    <Icon name="motorbike" size={28} />{' '}
                    {t('tandem.paired')
                      .replace('{name}', nameOf(pair.partnerId))
                      .replace(
                        '{driver}',
                        nameOf(pair.role === 'driver' ? state.userId : pair.partnerId),
                      )}
                  </p>
                  <button
                    className="poi-button"
                    onClick={() => tandem?.getState().dispatch({ type: 'unpair' })}
                  >
                    {t('tandem.unpair')}
                  </button>
                </article>
              )}
              {chat && <ChatPanel store={chat} variant="lobby" />}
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
                <article className="prep-card group-note">
                  <h3>{t('group.create')}</h3>
                  <fieldset disabled={busy}>
                    <legend>{t('prep.step1')}</legend>
                    <div className="group-difficulties">
                      {Object.values(difficulties).map((d) => (
                        <ChoiceButton
                          key={d.id}
                          className="poi-button"
                          shape="chip"
                          selected={difficulty === d.id}
                          onClick={() => setDifficulty(d.id)}
                        >
                          {t(`prep.${d.id}`)}
                        </ChoiceButton>
                      ))}
                    </div>
                  </fieldset>
                  <SeasonPicker value={seasonId} onChange={onSeasonChange} disabled={busy} />
                </article>
                <article className="prep-card group-note">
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
                </article>
              </div>
            </>
          )}
        </div>
        <footer className="group-actions">
          {busy && <p role="status">{t('group.busy')}</p>}
          {state.error && (
            <p className="prep-error" role="alert">
              {t(`group.error.${state.error}`)}
            </p>
          )}
          {state.room ? (
            <div className="group-action-row">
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
            </div>
          ) : (
            <div className="group-action-row group-entry-actions">
              <button className="poi-button" disabled={busy} onClick={onBack}>
                {t('group.back')}
              </button>
              <button
                className="poi-button prep-primary"
                disabled={busy}
                onClick={() => {
                  remember();
                  void state.create(nickname, difficulty, seasonId);
                }}
              >
                {t('group.create')}
              </button>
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
            </div>
          )}
        </footer>
      </div>
    </>
  );
}
