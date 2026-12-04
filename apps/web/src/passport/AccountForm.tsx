import { useEffect, useId, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import type { AccountStoreState } from './account-store';
import { t, type MessageKey } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import './passport.css';

type Props = {
  mode: 'upgrade' | 'signIn' | 'setPassword';
  account: StoreApi<AccountStoreState>;
  guestStampCount: number;
  onDone(): void;
  onCancel(): void;
  onPasswordNotSet(): void;
};

export function AccountForm({
  mode,
  account,
  guestStampCount,
  onDone,
  onCancel,
  onPasswordNotSet,
}: Props) {
  const state = useStore(account);
  const locale = useLocale();
  const id = useId();
  const first = useRef<HTMLInputElement>(null);
  const active = useRef(false);
  const submitting = useRef(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [validation, setValidation] = useState<MessageKey | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const busy = state.status !== 'ready';
  useEffect(() => {
    active.current = true;
    first.current?.focus();
    // Unmount releases local credentials; late responses must not close a newer panel.
    return () => {
      active.current = false;
    };
  }, []);
  const clear = () => {
    setEmail('');
    setPassword('');
    setRepeat('');
  };
  const cancel = () => {
    active.current = false;
    clear();
    onCancel();
  };
  const error =
    validation ??
    ((submitted || (mode === 'setPassword' && state.error === 'passwordNotSet')) && state.error
      ? `account.error.${state.error}`
      : null);
  return (
    <form
      className="passport-form"
      aria-labelledby={`${id}-title`}
      aria-busy={busy}
      noValidate
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          cancel();
        }
      }}
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy || submitting.current) return;
        const address = email.trim();
        if (mode !== 'setPassword' && !/^[^\s@]+@[^\s@]+$/.test(address)) {
          setValidation('account.error.invalidEmail');
          first.current?.focus();
          return;
        }
        if (password.length < 6) {
          setValidation('account.error.weakPassword');
          return;
        }
        if (mode !== 'signIn' && password !== repeat) {
          setValidation('account.passwordMismatch');
          return;
        }
        setValidation(null);
        setSubmitted(true);
        submitting.current = true;
        try {
          const ok =
            mode === 'setPassword'
              ? await account.getState().setPassword(password)
              : await account.getState()[mode](address, password);
          if (ok && active.current) {
            clear();
            onDone();
          } else if (
            !ok &&
            active.current &&
            mode === 'upgrade' &&
            account.getState().error === 'passwordNotSet'
          ) {
            clear();
            onPasswordNotSet();
          }
        } catch {
          // Only translated categories reach the UI, never SDK text or credentials.
          if (active.current) setValidation('account.error.unknown');
        } finally {
          submitting.current = false;
        }
      }}
    >
      <h3 id={`${id}-title`}>{t(`account.${mode}`, locale)}</h3>
      {mode === 'signIn' && guestStampCount > 0 && (
        <p className="passport-warning">{t('account.guestWarning', locale)}</p>
      )}
      {mode !== 'setPassword' && (
        <>
          <label htmlFor={`${id}-email`}>{t('account.email', locale)}</label>
          <input
            ref={first}
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            disabled={busy}
            onChange={(event) => setEmail(event.target.value)}
          />
        </>
      )}
      <label htmlFor={`${id}-password`}>{t('account.password', locale)}</label>
      <input
        ref={mode === 'setPassword' ? first : undefined}
        id={`${id}-password`}
        name="password"
        type="password"
        autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
        required
        minLength={6}
        value={password}
        disabled={busy}
        aria-describedby={`${id}-note`}
        onChange={(event) => setPassword(event.target.value)}
      />
      {mode !== 'signIn' && (
        <>
          <label htmlFor={`${id}-repeat`}>{t('account.repeatPassword', locale)}</label>
          <input
            id={`${id}-repeat`}
            name="repeatPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={6}
            value={repeat}
            disabled={busy}
            onChange={(event) => setRepeat(event.target.value)}
          />
        </>
      )}
      <p id={`${id}-note`} className="passport-note">
        {t('account.passwordNote', locale)}
      </p>
      {error && (
        <p role="alert" className="passport-warning">
          {t(error, locale)}
        </p>
      )}
      <div className="passport-actions">
        <button type="submit" disabled={busy}>
          {t(busy ? 'account.busy' : `account.${mode}`, locale)}
        </button>
        <button type="button" className="passport-secondary" onClick={cancel}>
          {t('account.cancel', locale)}
        </button>
      </div>
    </form>
  );
}
