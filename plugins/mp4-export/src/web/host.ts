import type { HostApi } from '../../../../shared/plugins/api';

let host: HostApi | null = null;
export const setHost = (h: HostApi) => void (host = h);
export function getHost(): HostApi {
  if (!host) throw new Error('mp4-export: plugin not activated');
  return host;
}
