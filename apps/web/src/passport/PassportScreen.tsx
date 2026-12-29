import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import { stampKeyId, type PassportCatalogEntry } from '@phuot/shared';
import type { PassportStoreState } from './passport-store';
import type { AccountStoreState } from './account-store';
import { AccountForm } from './AccountForm';
import { HolderPhoto } from './HolderPhoto';
import { MachineLines } from './MachineLines';
import { usePassport } from './PassportProvider';
import { PassportWarning } from './PassportWarning';
import { Stamp } from './stamps/Stamp';
import { t } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { stopNamesEn } from '@phuot/content';
import { BrocadeStrip } from '../ui/BrocadeStrip';
import { Button } from '../ui/Button';
import { Icon } from '../ui/icons';
import './passport.css';

type Props = {
  passport: StoreApi<PassportStoreState>;
  account: StoreApi<AccountStoreState>;
  catalog: readonly PassportCatalogEntry[];
  canSwitchAccount: boolean;
  onClose(): void;
};

/** Email dài thì xuống dòng ở trước dấu @ hoặc dấu chấm, giữa chữ chỉ khi vẫn chưa đủ. */
function EmailText({ value }: { value: string }) {
  return value.split(/(?=[@.])/).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}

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
  const stampOf = (key: string) => confirmed.get(key) ?? pending.get(key) ?? unbound.get(key);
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
        <header className="passport-heading ui-on-indigo">
          <h2 id={`${id}-title`}>{t('passport.title', locale)}</h2>
          <Button variant="outline" onClick={onClose}>
            <Icon name="close" size={18} />
            {t('passport.close', locale)}
          </Button>
        </header>
        <BrocadeStrip />
        <div className="passport-pages ui-on-cream">
          <section className="passport-page passport-account" aria-labelledby={`${id}-account`}>
            <div className="passport-holder">
              <HolderPhoto />
              <div>
                <h3 id={`${id}-account`}>{t('account.title', locale)}</h3>
                <p className="passport-identity">
                  {guest ? (
                    t('account.guest', locale)
                  ) : (
                    <EmailText value={auth.session?.email ?? ''} />
                  )}
                </p>
              </div>
            </div>
            {/* Biểu mẫu đang mở thì các nút này vốn đã tắt: giấu đi cho gọn chứ không gỡ, vì đóng biểu mẫu là trả tiêu điểm về đúng nút đã bấm. */}
            <div className="passport-actions" hidden={mode !== null}>
              {guest && (
                <Button
                  variant="primary"
                  shape="compact"
                  disabled={busy || mode !== null}
                  onClick={(event) => {
                    opener.current = event.currentTarget;
                    setMode('upgrade');
                  }}
                >
                  {t('account.upgrade', locale)}
                </Button>
              )}
              {!guest && (
                <Button
                  ref={passwordOpener}
                  variant="outline"
                  disabled={busy || mode !== null}
                  onClick={(event) => {
                    opener.current = event.currentTarget;
                    setMode('setPassword');
                  }}
                >
                  {t('account.setPassword', locale)}
                </Button>
              )}
              <Button
                variant="outline"
                disabled={!canSwitchAccount || busy || mode !== null}
                aria-describedby={!canSwitchAccount ? `${id}-locked` : undefined}
                onClick={(event) => {
                  opener.current = event.currentTarget;
                  setMode('signIn');
                }}
              >
                {t('account.signIn', locale)}
              </Button>
              {!guest && (
                <Button
                  variant="outline"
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
                </Button>
              )}
            </div>
            {!canSwitchAccount && (
              <p id={`${id}-locked`} className="passport-note">
                {t('account.error.locked', locale)}
              </p>
            )}
            {!mode && auth.error && (
              <PassportWarning role="alert">
                {t(`account.error.${auth.error}`, locale)}
              </PassportWarning>
            )}
            {passwordSaved && (
              <p role="status" className="passport-done">
                <Icon name="check" size={22} />
                <span>{t('account.passwordSaved', locale)}</span>
              </p>
            )}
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
            <p className="passport-note">{t('account.deviceNote', locale)}</p>
            <MachineLines
              lines={[
                [t('app.title', locale)],
                [
                  catalog[0]?.networkId ?? '',
                  `${catalog.filter((entry) => stampOf(stampKeyId(entry))).length}<${catalog.length}`,
                ],
              ]}
            />
          </section>
          <section className="passport-page passport-visas">
            <div className="passport-visas-heading">
              <h3>{t('passport.stamps', locale)}</h3>
              <div className="passport-totals" role="status">
                <strong>
                  {t('passport.savedCount', locale)
                    .replace('{count}', String(savedCount))
                    .replace('{total}', String(catalog.length))}
                </strong>
                <span>
                  {t('passport.pendingCount', locale).replace(
                    '{count}',
                    String(state.pending.length),
                  )}
                </span>
                {state.unbound.length > 0 && (
                  <span>
                    {t('passport.localCount', locale).replace(
                      '{count}',
                      String(state.unbound.length),
                    )}
                  </span>
                )}
              </div>
            </div>
            <div className="passport-sync" aria-live="polite">
              {state.status !== 'idle' && <p>{t(`passport.sync.${state.status}`, locale)}</p>}
              {state.error && (
                <PassportWarning>{t(`passport.error.${state.error}`, locale)}</PassportWarning>
              )}
              {state.localSaveFailed && (
                <PassportWarning role="alert">
                  {t('passport.localSaveFailed', locale)}
                </PassportWarning>
              )}
              {(needsGuest ||
                state.error ||
                state.status === 'waiting' ||
                state.status === 'error' ||
                state.localSaveFailed) && (
                <Button
                  variant="outline"
                  disabled={state.status === 'syncing'}
                  onClick={() => {
                    if (needsGuest) void recover();
                    else passport.getState().retry();
                  }}
                >
                  <Icon name="replay" size={20} />
                  {t('passport.retry', locale)}
                </Button>
              )}
            </div>
            <ol className="passport-stamps" aria-label={t('passport.stamps', locale)}>
              {catalog.map((entry) => {
                const key = stampKeyId(entry);
                const stamp = stampOf(key);
                const status = confirmed.has(key)
                  ? 'saved'
                  : pending.has(key)
                    ? 'pending'
                    : unbound.has(key)
                      ? 'local'
                      : 'unvisited';
                return (
                  <li key={key} className="passport-entry">
                    <Stamp id={entry.stopId} size={116} earned={stamp !== undefined} />
                    <h4>
                      {/* Catalog omits coordinates required by placeName; reuse its stop-name dictionary. */}
                      {locale === 'en' ? (stopNamesEn[entry.stopId] ?? entry.name) : entry.name}
                    </h4>
                    {stamp && (
                      <p className="passport-visited">
                        {t('passport.visitedAt', locale)}{' '}
                        <time dateTime={stamp.visitedAt}>
                          {dateFormat.format(new Date(stamp.visitedAt))}
                        </time>
                      </p>
                    )}
                    <p className={`passport-stamp passport-stamp--${status}`}>
                      <Icon name={status === 'saved' ? 'stamp' : 'ring'} size={16} />
                      {t(`passport.${status}`, locale)}
                    </p>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
