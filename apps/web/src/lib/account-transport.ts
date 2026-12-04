export type AccountErrorKind =
  | 'unconfigured'
  | 'network'
  | 'noSession'
  | 'userChanged'
  | 'emailTaken'
  | 'invalidEmail'
  | 'weakPassword'
  | 'passwordNotSet'
  | 'invalidCredentials'
  | 'emailNotConfirmed'
  | 'rateLimited'
  | 'unknown';

export class AccountTransportError extends Error {
  readonly kind: AccountErrorKind;
  constructor(kind: AccountErrorKind) {
    super(kind);
    this.name = 'AccountTransportError';
    this.kind = kind;
  }
}
export type AccountSession = { userId: string; email: string | null; isAnonymous: boolean };
export interface AccountTransport {
  /** Read only. Session read failures throw network rather than returning null. */
  currentSession(): Promise<AccountSession | null>;
  /** Create an anonymous user only after confirming there is no session. */
  ensureSession(): Promise<AccountSession>;
  upgrade(email: string, password: string): Promise<AccountSession>;
  setPassword(password: string): Promise<AccountSession>;
  signIn(email: string, password: string): Promise<AccountSession>;
  /** Sign out of this device with scope local. */
  signOut(): Promise<void>;
  onSessionChange(listener: (session: AccountSession | null) => void): () => void;
}
