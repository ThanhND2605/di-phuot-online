import { useEffect, useId, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import { quickReactions } from '@phuot/content';
import { t, type MessageKey } from '../i18n';
import type { ChatStoreEntry, ChatStoreState } from '../net/chat-store';

const focusInputs = new WeakMap<StoreApi<ChatStoreState>, Set<() => void>>();

/** HUD keyboard integration can open and focus chat without querying the DOM. */
export function openChat(store: StoreApi<ChatStoreState>): void {
  store.getState().setOpen(true);
  // Already-open panels need focus too; newly mounted inputs focus in the effect below.
  focusInputs.get(store)?.forEach((focus) => focus());
}

export function ChatPanel({
  store,
  variant,
}: {
  store: StoreApi<ChatStoreState>;
  variant: 'hud' | 'lobby';
}) {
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
  const lifetime = useRef(0);

  useEffect(() => {
    const focus = () => input.current?.focus();
    const callbacks = focusInputs.get(store) ?? new Set<() => void>();
    callbacks.add(focus);
    focusInputs.set(store, callbacks);
    return () => {
      callbacks.delete(focus);
      if (!callbacks.size) focusInputs.delete(store);
    };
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
    return () => {
      // A transport reply may arrive after unmount or after switching the supplied store.
      lifetime.current++;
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
    const generation = lifetime.current;
    const pending = store.getState().send(text);
    const optimistic = store.getState().messages.at(-1);
    if (fromInput && optimistic?.self && optimistic !== before.at(-1)) setDraft('');
    const result = await pending;
    if (generation !== lifetime.current || result === 'empty') return;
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
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                // Game listeners on window bubble must not receive typing or shortcuts.
                // Capture listeners will be guarded by the later HUD integration.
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
          <button
            ref={toggle}
            type="button"
            className="hud-panel poi-button chat-toggle"
            data-testid="chat-toggle"
            aria-label={
              unread ? t('chat.openUnread').replace('{count}', String(unread)) : t('chat.open')
            }
            aria-expanded={false}
            aria-controls={panelId}
            onClick={() => openChat(store)}
          >
            <span aria-hidden="true">💬</span>
            {unread > 0 && (
              <span className="chat-badge" aria-hidden="true">
                {unread}
              </span>
            )}
          </button>
          {toast && (
            <p className="hud-panel chat-toast" role="status">
              <strong>{toast.nickname}</strong>: {toast.text}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
