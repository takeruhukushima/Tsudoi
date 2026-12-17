// MAGI
// Jetstream のライブ購読。ページを開いている間だけ site.standard.* を追う。
// 注意（Phase 0 実測）：identity/account イベントは wantedCollections で絞れず、ライブで約 1,500 件/分・0.34MB/分流れる。
// 長時間の replay は identity イベントだけで数百 MB/時 になるため、短時間（RESUME_WINDOW）の再接続にだけ cursor を使う。
import { ENDPOINTS } from '../../config/site';
import { COLLECTIONS } from './uri';

export interface CommitEvent {
  did: string;
  time_us: number;
  collection: string;
  rkey: string;
  operation: 'create' | 'update' | 'delete';
  record?: unknown;
  cid?: string;
}

const CURSOR_KEY = 'tsudoi:jetstream-cursor';
const RESUME_WINDOW_US = 10 * 60 * 1e6;

export interface JetstreamHandle {
  close(): void;
}

export function subscribe(onCommit: (e: CommitEvent) => void, onStatus: (s: 'connecting' | 'live' | 'closed') => void): JetstreamHandle {
  let ws: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  let lastUs = 0;

  const connect = () => {
    if (closed) return;
    onStatus('connecting');
    const q = new URLSearchParams();
    for (const c of [COLLECTIONS.document, COLLECTIONS.recommend, COLLECTIONS.subscription, COLLECTIONS.publication]) q.append('wantedCollections', c);
    const saved = Number(localStorage.getItem(CURSOR_KEY) ?? 0);
    if (saved && Date.now() * 1000 - saved < RESUME_WINDOW_US) q.set('cursor', String(saved));
    const base = ENDPOINTS.jetstream[attempt % ENDPOINTS.jetstream.length];
    ws = new WebSocket(`${base}?${q}`);
    ws.onopen = () => {
      attempt = 0;
      onStatus('live');
    };
    ws.onmessage = (m) => {
      const e = JSON.parse(m.data as string);
      lastUs = e.time_us ?? lastUs;
      if (e.kind !== 'commit' || !e.commit) return;
      onCommit({ did: e.did, time_us: e.time_us, ...e.commit });
    };
    ws.onclose = () => {
      if (lastUs) localStorage.setItem(CURSOR_KEY, String(lastUs));
      onStatus('closed');
      if (!closed) setTimeout(connect, Math.min(30000, 1000 * 2 ** attempt++));
    };
    ws.onerror = () => ws?.close();
  };

  const saveTimer = setInterval(() => lastUs && localStorage.setItem(CURSOR_KEY, String(lastUs)), 5000);
  const onHide = () => lastUs && localStorage.setItem(CURSOR_KEY, String(lastUs));
  addEventListener('pagehide', onHide);
  connect();

  return {
    close() {
      closed = true;
      clearInterval(saveTimer);
      removeEventListener('pagehide', onHide);
      ws?.close();
    },
  };
}
// /MAGI
