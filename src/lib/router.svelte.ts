// MAGI
// ハッシュルーター（GitHub Pages で 404 フォールバック不要）
import { isRoom, type Room } from './domain/authorship';

export interface Route {
  path: string[];
  query: URLSearchParams;
}

function parse(): Route {
  const raw = location.hash.replace(/^#\/?/, '');
  const [p, q = ''] = raw.split('?');
  return { path: p.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(q) };
}

class Router {
  route = $state<Route>(parse());
  constructor() {
    addEventListener('hashchange', () => {
      this.route = parse();
      scrollTo({ top: 0 });
    });
  }
}
export const router = new Router();

export const href = {
  home: () => '#/',
  trend: () => '#/trend',
  latest: () => '#/new',
  ranking: (period?: string) => (period ? `#/ranking?period=${period}` : '#/ranking'),
  room: (r: Room) => `#/room/${r}`,
  tags: () => '#/tags',
  tag: (t: string) => `#/tag/${encodeURIComponent(t)}`,
  author: (did: string) => `#/author/${encodeURIComponent(did)}`,
  search: (q?: string) => (q ? `#/search?q=${encodeURIComponent(q)}` : '#/search'),
  article: (uri: string) => `#/a/${encodeURIComponent(uri)}`,
  git: () => '#/git',
  badges: () => '#/badges',
  community: () => '#/community',
  about: () => '#/about',
  write: () => '#/write',
};

/** 部屋フィルター（全ページ共通、localStorage に保存） */
class RoomState {
  room = $state<Room>(isRoom(localStorage.getItem('tsudoi:room')) ? (localStorage.getItem('tsudoi:room') as Room) : 'all');
  set(r: Room) {
    this.room = r;
    localStorage.setItem('tsudoi:room', r);
  }
}
export const roomState = new RoomState();
// /MAGI
