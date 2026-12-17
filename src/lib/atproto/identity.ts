// MAGI
// DID → PDS / アカウント作成時刻の解決。did:plc は plc.directory、did:web は /.well-known/did.json
import { ENDPOINTS } from '../../config/site';
import { getJson } from './http';

interface DidDoc {
  id: string;
  alsoKnownAs?: string[];
  service?: { id: string; type: string; serviceEndpoint: string }[];
}

const pdsCache = new Map<string, Promise<string>>();

export async function resolveDidDoc(did: string): Promise<DidDoc> {
  if (did.startsWith('did:plc:')) return getJson<DidDoc>(`${ENDPOINTS.plc}/${did}`);
  if (did.startsWith('did:web:')) {
    const host = decodeURIComponent(did.slice('did:web:'.length).split(':')[0]);
    return getJson<DidDoc>(`https://${host}/.well-known/did.json`);
  }
  throw new Error(`unsupported did method: ${did}`);
}

export function resolvePds(did: string): Promise<string> {
  let p = pdsCache.get(did);
  if (!p) {
    p = resolveDidDoc(did).then((doc) => {
      const svc = doc.service?.find((s) => s.id === '#atproto_pds' || s.id === `${did}#atproto_pds`);
      if (!svc) throw new Error(`no PDS for ${did}`);
      return svc.serviceEndpoint.replace(/\/$/, '');
    });
    p.catch(() => pdsCache.delete(did));
    pdsCache.set(did, p);
  }
  return p;
}

/** did:plc の最初の操作時刻 = アカウント作成時刻。did:web は分からないので undefined */
export async function fetchAccountCreatedAt(did: string): Promise<string | undefined> {
  if (!did.startsWith('did:plc:')) return undefined;
  const log = await getJson<{ createdAt: string }[]>(`${ENDPOINTS.plc}/${did}/log/audit`);
  return log[0]?.createdAt;
}

/** ハンドル → DID（レンズ入力用）。AppView の resolveHandle を使う */
export async function resolveHandle(handle: string): Promise<string> {
  const h = handle.replace(/^@/, '').trim();
  if (h.startsWith('did:')) return h;
  const r = await getJson<{ did: string }>(`${ENDPOINTS.bskyAppView}/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(h)}`);
  return r.did;
}
// /MAGI
