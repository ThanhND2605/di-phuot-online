import { useEffect, useId, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import { stampKeyId, type PassportCatalogEntry } from '@phuot/shared';
import type { PassportStoreState } from './passport-store';
import type { AccountStoreState } from './account-store';
import { AccountForm } from './AccountForm';
import { usePassport } from './PassportProvider';
import { t } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { stopNamesEn } from '@phuot/content';
import './passport.css';

type Props = {
  passport: StoreApi<PassportStoreState>;
  account: StoreApi<AccountStoreState>;
  catalog: readonly PassportCatalogEntry[];
  canSwitchAccount: boolean;
  onClose(): void;
};

export function PassportScreen({ passport, account, catalog, canSwitchAccount, onClose }: Props) {
  const { recover } = usePassport();
  const state = useStore(passport);
  const auth = useStore(account);
  const locale = useLocale();
  const id = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const refreshed = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const passwordOpener = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<'upgrade' | 'signIn' | 'setPassword' | null>(null);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const guest = !auth.session || auth.session.isAnonymous;
  const busy = auth.status !== 'ready';
  const needsGuest = state.userId === null && state.unbound.length > 0;
  useEffect(() => {
    if (!refreshed.current && passport.getState().userId) {
      refreshed.current = true;
      void passport.getState().refresh();
    }
  }, [passport]);
  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);
  useEffect(() => {
    if (mode === 'setPassword') opener.current = passwordOpener.current;
    if (mode === null) opener.current?.focus();
  }, [mode]);
  const closeForm = () => {
    setMode(null);
  };
  const confirmed = new Map(state.confirmed.map((stamp) => [stampKeyId(stamp), stamp]));
  const pending = new Map(state.pending.map((stamp) => [stampKeyId(stamp), stamp]));
  const unbound = new Map(state.unbound.map((stamp) => [stampKeyId(stamp), stamp]));
  const savedCount = catalog.filter((entry) => confirmed.has(stampKeyId(entry))).length;
  const dateFormat = new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US', {
    dateStyle: 'medium',
  });
  return (
    <div className="passport-backdrop">
      <div
        ref={dialog}
        tabIndex={-1}
        className="passport-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        onClickCapture={() => setPasswordSaved(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setPasswordSaved(false);
            event.preventDefault();
            event.stopPropagation();
            if (mode) closeForm();
            else onClose();
          }
          if (event.key === 'Tab') {
            const controls = Array.from(
              dialog.current?.querySelectorAll<HTMLElement>(
                'button:not(:disabled), input:not(:disabled)',
              ) ?? [],
            );
            const index = controls.indexOf(document.activeElement as HTMLElement);
            if (index < 0 || (event.shiftKey ? index === 0 : index === controls.length - 1)) {
              event.preventDefault();
              controls[event.shiftKey ? controls.length - 1 : 0]?.focus();
            }
          }
        }}
      >
        <header className="passport-heading">
          <h2 id={`${id}-title`}>{t('passport.title', locale)}</h2>
          <button className="passport-secondary" onClick={onClose}>
            {t('passport.close', locale)}
          </button>
        </header>
        <section className="passport-account" aria-labelledby={`${id}-account`}>
          <h3 id={`${id}-account`}>{t('account.title', locale)}</h3>
          <p className="passport-identity">
            {guest ? t('account.guest', locale) : auth.session?.email}
          </p>
          <div className="passport-actions">
            {guest && (
              <button
                disabled={busy || mode !== null}
                onClick={(event) => {
                  opener.current = event.currentTarget;
                  setMode('upgrade');
                }}
              >
                {t('account.upgrade', locale)}
              </button>
            )}
            {!guest && (
              <button
                ref={passwordOpener}
                disabled={busy || mode !== null}
                onClick={(event) => {
                  opener.current = event.currentTarget;
                  setMode('setPassword');
                }}
              >
                {t('account.setPassword', locale)}
              </button>
            )}
            <button
              className="passport-secondary"
              disabled={!canSwitchAccount || busy || mode !== null}
              aria-describedby={!canSwitchAccount ? `${id}-locked` : undefined}
              onClick={(event) => {
                opener.current = event.currentTarget;
                setMode('signIn');
              }}
            >
              {t('account.signIn', locale)}
            </button>
            {!guest && (
              <button
                className="passport-secondary"
                disabled={!canSwitchAccount || busy || mode !== null}
                aria-describedby={!canSwitchAccount ? `${id}-locked` : undefined}
                onClick={() => {
                  // Pending belongs to this user even after the local session ends.
                  if (
                    state.pending.length > 0 &&
                    !window.confirm(t('account.signOutPending', locale))
                  )
                    return;
                  void account.getState().signOut();
                }}
              >
                {t('account.signOut', locale)}
              </button>
            )}
          </div>
          {!canSwitchAccount && (
            <p id={`${id}-locked`} className="passport-note">
              {t('account.error.locked', locale)}
            </p>
          )}
          {!mode && auth.error && (
            <p role="alert" className="passport-warning">
              {t(`account.error.${auth.error}`, locale)}
            </p>
          )}
          {passwordSaved && <p role="status">{t('account.passwordSaved', locale)}</p>}
          <p className="passport-note">{t('account.deviceNote', locale)}</p>
          {mode && (
            <AccountForm
              key={mode}
              mode={mode}
              account={account}
              guestStampCount={
                guest
                  ? new Set([...confirmed.keys(), ...pending.keys(), ...unbound.keys()]).size
                  : 0
              }
              onDone={() => {
                if (mode === 'setPassword') setPasswordSaved(true);
                closeForm();
              }}
              onCancel={closeForm}
              onPasswordNotSet={() => setMode('setPassword')}
            />
          )}
        </section>
        <div className="passport-totals" role="status">
          <strong>
            {t('passport.savedCount', locale)
              .replace('{count}', String(savedCount))
              .replace('{total}', String(catalog.length))}
          </strong>
          <span>
            {t('passport.pendingCount', locale).replace('{count}', String(state.pending.length))}
          </span>
          {state.unbound.length > 0 && (
            <span>
              {t('passport.localCount', locale).replace('{count}', String(state.unbound.length))}
            </span>
          )}
        </div>
        <div className="passport-sync" aria-live="polite">
          {state.status !== 'idle' && <p>{t(`passport.sync.${state.status}`, locale)}</p>}
          {state.error && (
            <p className="passport-warning">{t(`passport.error.${state.error}`, locale)}</p>
          )}
          {state.localSaveFailed && (
            <p role="alert" className="passport-warning">
              {t('passport.localSaveFailed', locale)}
            </p>
          )}
          {(needsGuest ||
            state.error ||
            state.status === 'waiting' ||
            state.status === 'error' ||
            state.localSaveFailed) && (
            <button
              disabled={state.status === 'syncing'}
              onClick={() => {
                if (needsGuest) void recover();
                else passport.getState().retry();
              }}
            >
              {t('passport.retry', locale)}
            </button>
          )}
        </div>
        <ol className="passport-stamps" aria-label={t('passport.stamps', locale)}>
          {catalog.map((entry) => {
            const key = stampKeyId(entry);
            const stamp = confirmed.get(key) ?? pending.get(key) ?? unbound.get(key);
            const status = confirmed.has(key)
              ? 'saved'
              : pending.has(key)
                ? 'pending'
                : unbound.has(key)
                  ? 'local'
                  : 'unvisited';
            return (
              <li key={key} className="passport-entry">
                <span className={`passport-stamp passport-stamp--${status}`}>
                  <span aria-hidden="true">{status === 'saved' ? '✿' : '◇'}</span>
                  {t(`passport.${status}`, locale)}
                </span>
                <div>
                  <h3>
                    {/* Catalog omits coordinates required by placeName; reuse its stop-name dictionary. */}
                    {locale === 'en' ? (stopNamesEn[entry.stopId] ?? entry.name) : entry.name}
                  </h3>
                  {stamp && (
                    <p>
                      {t('passport.visitedAt', locale)}{' '}
                      <time dateTime={stamp.visitedAt}>
                        {dateFormat.format(new Date(stamp.visitedAt))}
                      </time>
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
