import type { ConfirmedStamp, PendingStamp } from '@phuot/shared';

export type PassportFailureKind =
  'unconfigured' | 'network' | 'auth' | 'userMismatch' | 'rateLimited' | 'forbidden' | 'invalid';
export class PassportTransportError extends Error {
  readonly kind: PassportFailureKind;
  constructor(kind: PassportFailureKind) {
    super(kind);
    this.name = 'PassportTransportError';
    this.kind = kind;
  }
}
export interface PassportTransport {
  /** Return the user's entire canonical passport after sending. */
  sendStamps(userId: string, stamps: readonly PendingStamp[]): Promise<ConfirmedStamp[]>;
  fetchStamps(userId: string): Promise<ConfirmedStamp[]>;
}
