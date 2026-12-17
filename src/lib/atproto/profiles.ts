// MAGI
import { ENDPOINTS } from '../../config/site';
import type { Profile } from '../types';
import { getJson } from './http';

/** api.bsky.app の getProfiles（25件ずつ）でハンドル・表示名・アバターを引く。Bluesky アカウントでない DID は返らない */
export async function fetchProfiles(dids: string[]): Promise<Profile[]> {
  const out: Profile[] = [];
  for (let i = 0; i < dids.length; i += 25) {
    const q = new URLSearchParams();
    for (const d of dids.slice(i, i + 25)) q.append('actors', d);
    try {
      const r = await getJson<{ profiles: { did: string; handle: string; displayName?: string; avatar?: string }[] }>(
        `${ENDPOINTS.bskyAppView}/xrpc/app.bsky.actor.getProfiles?${q}`,
      );
      for (const p of r.profiles) out.push({ did: p.did, handle: p.handle, displayName: p.displayName, avatar: p.avatar, fetchedAt: Date.now() });
    } catch (e) {
      console.warn('[tsudoi] getProfiles', e);
    }
  }
  return out;
}
// /MAGI
