export const TRUSTED_PROXY_HOPS = 1;

export interface ProxyTrustTarget {
  set(setting: string, value: unknown): unknown;
}

export function applyProxyTrust(target: ProxyTrustTarget, trustProxy: boolean): void {
  if (!trustProxy) return;
  target.set('trust proxy', TRUSTED_PROXY_HOPS);
}
