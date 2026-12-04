import 'server-only';
import { SUPABASE_URL, BUCKET } from './config';

function key(): string {
  const k = process.env.SUPABASE_SECRET_KEY;
  if (!k) throw new Error('SUPABASE_SECRET_KEY 未設定');
  return k;
}
function headers(extra: Record<string, string> = {}): Record<string, string> {
  const k = key();
  const h: Record<string, string> = { apikey: k, ...extra };
  // 舊版 service_role 是 JWT，需要同時放在 Authorization；新版 sb_secret_ 只放 apikey
  if (k.startsWith('eyJ')) h.Authorization = `Bearer ${k}`;
  return h;
}

/** PostgREST 小包裝。path 例如 'xmas_participants?select=*&order=sort' */
export async function rest<T = unknown>(path: string, init: { method?: string; body?: unknown; prefer?: string } = {}): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: init.method || 'GET',
    headers: headers({
      'Content-Type': 'application/json',
      ...(init.prefer ? { Prefer: init.prefer } : {}),
    }),
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`DB ${res.status}: ${await res.text()}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

export const enc = encodeURIComponent;

export async function signedUpload(path: string): Promise<string> {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/upload/sign/${BUCKET}/${path}`, {
    method: 'POST', headers: headers({ 'Content-Type': 'application/json', 'x-upsert': 'true' }), body: '{}', cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Storage ${res.status}: ${await res.text()}`);
  const j = await res.json() as { url: string };
  return `${SUPABASE_URL}/storage/v1${j.url}`;
}

export async function signedUrls(paths: string[], expiresIn = 3600): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/${BUCKET}`, {
    method: 'POST', headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ expiresIn, paths }), cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Storage ${res.status}: ${await res.text()}`);
  const arr = await res.json() as { path: string; signedURL: string | null }[];
  const out: Record<string, string> = {};
  for (const r of arr) if (r.signedURL) out[r.path] = `${SUPABASE_URL}/storage/v1${r.signedURL}`;
  return out;
}

export async function removeObjects(paths: string[]): Promise<void> {
  if (!paths.length) return;
  await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}`, {
    method: 'DELETE', headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ prefixes: paths }), cache: 'no-store',
  });
}

/** 伺服器端直接讀 Storage 檔案（轉存雲端用） */
export async function download(path: string): Promise<{ bytes: ArrayBuffer; type: string }> {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, { headers: headers(), cache: 'no-store' });
  if (!res.ok) throw new Error(`Storage ${res.status}`);
  return { bytes: await res.arrayBuffer(), type: res.headers.get('content-type') || 'application/octet-stream' };
}
