import type { StoreApi } from 'zustand/vanilla';
import type { ConfirmedStamp, PendingStamp, StampKey } from '@phuot/shared';
import type { PassportFailureKind, PassportTransport } from '../lib/passport-transport';
import type {
  loadPassportCache,
  writePassportCache,
  loadUnboundStamps,
  addUnboundStamp,
  bindUnboundStamps,
  StorageFailure,
} from '../lib/passport-storage';

export const PASSPORT_RETRY_DELAYS_MS = [2000, 5000, 15000, 30000, 60000] as const;
export type PassportSyncStatus = 'idle' | 'syncing' | 'waiting' | 'error';
export type PassportErrorKind = PassportFailureKind | StorageFailure;
export interface PassportStorage {
  loadPassportCache: typeof loadPassportCache;
  writePassportCache: typeof writePassportCache;
  loadUnboundStamps: typeof loadUnboundStamps;
  addUnboundStamp: typeof addUnboundStamp;
  bindUnboundStamps: typeof bindUnboundStamps;
}
export interface PassportStoreDeps {
  storage: PassportStorage;
  transport: PassportTransport;
  now(): Date;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  isOnline(): boolean;
}
export interface PassportStoreState {
  userId: string | null;
  confirmed: ConfirmedStamp[];
  pending: PendingStamp[];
  unbound: PendingStamp[];
  status: PassportSyncStatus;
  error: PassportErrorKind | null;
  localSaveFailed: boolean;
  setUser(userId: string | null, options?: { bindUnbound?: boolean }): void;
  recordArrival(key: StampKey): void;
  sync(): Promise<void>;
  refresh(): Promise<void>;
  retry(): void;
  handleStorageKey(key: string | null): void;
  setOnline(online: boolean): void;
  dispose(): void;
}
export function createPassportStore(deps: PassportStoreDeps): StoreApi<PassportStoreState> {
  void deps;
  throw new Error('not implemented');
}
