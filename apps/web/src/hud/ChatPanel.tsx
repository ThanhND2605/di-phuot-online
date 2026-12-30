import { createPortal } from 'react-dom';
import { useHudPins } from './hud-prefs';
import { HudPin } from './HudMenu';
import { useEffect, useId, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import { quickReactions } from '@phuot/content';
import { t, type MessageKey } from '../i18n';
import type { ChatStoreEntry, ChatStoreState } from '../net/chat-store';
import { openChat, registerChatFocus } from './chat-focus';

function ChatToast({ entry }: { entry: ChatStoreEntry }) {
  return (
    <p className="hud-note chat-toast" role="status">
      <span className="chat-toast-face" aria-hidden="true">
        {[...entry.nickname][0]}
      </span>
      <span>
        <strong>{entry.nickname}</strong>
        <span className="hud-spoken">:</span> {entry.text}
      </span>
    </p>
  );
}

export function ChatPanel({
  store,
  variant,
  pinHost,
  noteHost,
}: {
  store: StoreApi<ChatStoreState>;
  variant: 'hud' | 'lobby';
  pinHost?: HTMLDivElement | null;
  /** Where the other messages of the ride stand; without it a message shows beside the map. */
  noteHost?: HTMLDivElement | null;
}) {
  const pins = useHudPins();
  const { messages, unread, open } = useStore(store);
  const expanded = variant === 'lobby' || open;
  const panelId = useId();
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState<MessageKey>();
  const [toast, setToast] = useState<ChatStoreEntry>();
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lifetime = useRef({ generation: 0 });

  useEffect(() => {
    const focus = () => input.current?.focus();
    return registerChatFocus(store, focus);
  }, [store]);

  useEffect(() => {
    if (variant !== 'lobby') return;
    // A visible lobby log counts as read, even though it has no collapse control.
    store.getState().setOpen(true);
    return () => store.getState().setOpen(false);
  }, [store, variant]);

  useEffect(() => {
    if (expanded && variant === 'hud') input.current?.focus();
  }, [expanded, variant]);

  useEffect(() => {
    const element = log.current;
    if (expanded && element) element.scrollTop = element.scrollHeight;
  }, [messages, expanded]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.open || !state.messages.length) {
        clearTimeout(timer);
        setToast(undefined);
        return;
      }
      if (variant !== 'hud' || state.messages === previous.messages) return;
      // Compare IDs rather than length because history stays capped at 50 messages.
      const known = new Set(previous.messages.map(({ id }) => id));
      const incoming = state.messages.filter((entry) => !entry.self && !known.has(entry.id));
      const latest = incoming[incoming.length - 1];
      if (!latest) return;
      clearTimeout(timer);
      setToast(latest);
      timer = setTimeout(() => setToast(undefined), 4000);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [store, variant]);

  useEffect(() => {
    const token = lifetime.current;
    return () => {
      // A transport reply may arrive after unmount or after switching the supplied store.
      token.generation++;
      clearTimeout(noticeTimer.current);
    };
  }, [store]);

  const close = () => {
    store.getState().setOpen(false);
    requestAnimationFrame(() => toggle.current?.focus());
  };
  const send = async (text: string, fromInput = false) => {
    // Read the draft before awaiting transport so a slow send cannot erase new typing.
    const before = store.getState().messages;
    const generation = lifetime.current.generation;
    const pending = store.getState().send(text);
    const optimistic = store.getState().messages.at(-1);
    if (fromInput && optimistic?.self && optimistic !== before.at(-1)) setDraft('');
    const result = await pending;
    if (generation !== lifetime.current.generation || result === 'empty') return;
    clearTimeout(noticeTimer.current);
    setNotice(
      result === 'rateLimited'
        ? 'chat.rateLimited'
        : result === 'failed'
          ? 'chat.failed'
          : undefined,
    );
    if (result === 'rateLimited' || result === 'failed') {
      noticeTimer.current = setTimeout(() => setNotice(undefined), 4000);
    }
  };

  return (
    <section
      className={`chat-panel chat-panel-${variant}`}
      data-testid="chat-panel"
      data-chat-count={messages.length}
      aria-label={t('chat.title')}
      onKeyDown={(event) => {
        // Escape also closes HUD chat while its log or emoji buttons have focus.
        if (event.key === 'Escape' && variant === 'hud' && expanded) {
          event.stopPropagation();
          event.preventDefault();
          close();
        }
      }}
    >
      {expanded ? (
        <div className="hud-panel chat-window" id={panelId}>
          <header className="chat-heading">
            <strong>{t('chat.title')}</strong>
            {variant === 'hud' && (
              <button
                type="button"
                className="poi-button"
                aria-label={t('chat.close')}
                onClick={close}
              >
                {t('chat.close')}
              </button>
            )}
          </header>
          <div
            ref={log}
            className="chat-log"
            role="log"
            aria-live="polite"
            aria-label={t('chat.messages')}
            tabIndex={0}
          >
            {!messages.length && <p className="chat-empty">{t('chat.empty')}</p>}
            {messages.map((entry) => (
              <article
                key={entry.id}
                className={`chat-message${entry.self ? ' chat-message-self' : ''}`}
              >
                <strong>{entry.nickname}</strong>
                <p>{entry.text}</p>
                {entry.failed && <small className="chat-failed">{t('chat.failed')}</small>}
              </article>
            ))}
          </div>
          <div className="chat-reactions" role="group" aria-label={t('chat.reactions')}>
            {quickReactions.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="poi-button"
                aria-label={t('chat.sendReaction').replace('{emoji}', emoji)}
                onClick={() => void send(emoji)}
              >
                {emoji}
              </button>
            ))}
          </div>
          <form
            className="chat-form"
            onSubmit={(event) => {
              event.preventDefault();
              void send(draft, true);
            }}
          >
            <input
              ref={input}
              data-testid="chat-input"
              value={draft}
              maxLength={200}
              aria-label={t('chat.input')}
              placeholder={t('chat.placeholder')}
              onFocus={() => {
                // Release keys pressed before focus; their real keyup is isolated below.
                for (const code of [
                  'KeyW',
                  'KeyA',
                  'KeyS',
                  'KeyD',
                  'ArrowUp',
                  'ArrowDown',
                  'ArrowLeft',
                  'ArrowRight',
                  'KeyQ',
                  'KeyE',
                ]) {
                  window.dispatchEvent(new KeyboardEvent('keyup', { code }));
                }
              }}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                // Game listeners on window bubble must not receive typing or shortcuts.
                // PhotoPanel also checks input targets before its capture-phase shortcuts.
                event.stopPropagation();
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Escape' && variant === 'hud') {
                  event.preventDefault();
                  close();
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  if (!event.repeat) void send(draft, true);
                }
              }}
              onKeyUp={(event) => {
                // Key releases must stay out of the game's window bubble listeners too.
                event.stopPropagation();
              }}
            />
            <button type="submit" className="poi-button" aria-label={t('chat.send')}>
              {t('chat.send')}
            </button>
          </form>
          {notice && (
            <p className="chat-notice" role="status">
              {t(notice)}
            </p>
          )}
        </div>
      ) : (
        <div className="chat-collapsed">
          {pins.includes('chat') &&
            pinHost &&
            createPortal(
              <HudPin
                action={{
                  id: 'chat',
                  icon: 'chat',
                  emoji: '💬',
                  key: 'Enter',
                  label: 'chat.title',
                  run: () => openChat(store),
                  badge: unread,
                }}
                ref={toggle}
                className="chat-toggle"
                data-testid="chat-toggle"
                aria-label={
                  unread ? t('chat.openUnread').replace('{count}', String(unread)) : t('chat.open')
                }
                aria-expanded={false}
                aria-controls={panelId}
              />,
              pinHost,
            )}
          {toast &&
            (noteHost ? (
              createPortal(<ChatToast entry={toast} />, noteHost)
            ) : (
              <ChatToast entry={toast} />
            ))}
        </div>
      )}
    </section>
  );
}
