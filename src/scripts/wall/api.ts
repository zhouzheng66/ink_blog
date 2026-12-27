export type Entry = {
  id: number; at: number; index: number; color: number; nick: string; target: number | null;
};
export type Update = {
  seed?: number[]; events: Entry[]; now: number; nextAt: number; paused: boolean; version: number;
};
export type Mark = Pick<Entry, 'index' | 'color' | 'nick'> & { previous: number };

// 本地三个读者入口连接同一面墙。远程静态站不访问读者的本机服务。
const local = location.hostname === '127.0.0.1' && ['4321', '4333', '4334'].includes(location.port);
const base = local ? 'http://127.0.0.1:4335' : '/pixel-wall';

async function request<T>(path: string, body?: Mark): Promise<T> {
  const response = await fetch(base + path, {
    credentials: 'include', signal: AbortSignal.timeout(6000),
    ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  if (!response.headers.get('content-type')?.includes('application/json')) throw Error('像素墙服务暂时不可用。');
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}
export const save = (mark: Mark) => request<{ id: number }>('/place', mark);
export const read = (version: number) => request<Update>('/state?since=' + version);

export function subscribe(notify: (reason: string) => void, disconnected: () => void) {
  const stream = new EventSource(base + '/events', { withCredentials: true });
  stream.onmessage = event => notify(event.data);
  stream.onerror = disconnected;
  return () => stream.close();
}
