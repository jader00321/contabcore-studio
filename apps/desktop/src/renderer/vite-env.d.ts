import type { ContabCoreBridgeApi } from '@contabcore/shared/contracts/ipc';

declare module '*.css' {}

declare global {
  interface Window {
    contabCore?: ContabCoreBridgeApi;
  }
}
