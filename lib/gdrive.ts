import 'server-only';
import { writable, rest, enc, download } from './db';

/**
 * Google 雲端自動存檔：主辦在後台按一次「連結 Google 雲端」授權（只拿 drive.file，
 * 也就是只能碰這個網站自己建立的檔案），之後每段短片交出去、完整影片產生後都自動上傳。
 * refresh token 存在 xmas_settings（RLS 鎖住，只有伺服器讀得到）。
 */
const KEY = 'google_drive';
export const SCOPE = 'https://www.googleapis.com/auth/drive.file';
type Conn = { refresh_token: string; folder_id: string; test_folder_id?: string; photo_folder_id?: string; test_photo_folder_id?: string; email?: string };

/** 固定的授權回呼網址，要和 Google 用戶端設定的一字不差 */
export const REDIRECT = process.env.GOOGLE_REDIRECT_URI || 'https://30-is-the-new-20.vercel.app/api/admin/google/callback';

export const configured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export async function getConn(): Promise<Conn | null> {
  const rows = await rest<{ value: Conn | null }[]>(`xmas_settings?key=eq.${KEY}&select=value`);
  return rows[0]?.value?.refresh_token ? rows[0].value : null;
}
export async function saveConn(c: Conn | null) {
  await rest('xmas_settings?on_conflict=key', { method: 'POST', prefer: 'resolution=merge-duplicates', body: { key: KEY, value: c, updated_at: new Date().toISOString() } });
}

export function authUrl(redirect: string, state: string) {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: redirect, response_type: 'code', scope: `${SCOPE} email`,
    access_type: 'offline', prompt: 'consent', state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function token(params: Record<string, string>) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...params }),
  });
  const j = await res.json() as { access_token?: string; refresh_token?: string; id_token?: string; error?: string };
  if (!res.ok || !j.access_token) throw new Error(`Google 授權失敗：${j.error || res.status}`);
  return j;
}

async function api<T>(at: string, url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${at}`, ...(init.headers || {}) } });
  if (!res.ok) throw new Error(`Google 雲端 ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<T>;
}

async function mkFolder(at: string, name: string, parent?: string) {
  const f = await api<{ id: string }>(at, 'https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', ...(parent ? { parents: [parent] } : {}) }),
  });
  return f.id;
}

/** 授權回來：換 token、建資料夾、存起來 */
export async function connect(code: string, redirect: string) {
  writable();
  const t = await token({ code, redirect_uri: redirect, grant_type: 'authorization_code' });
  if (!t.refresh_token) throw new Error('沒有拿到長期授權，請到 Google 帳戶移除這個應用程式的權限後再連一次');
  let email: string | undefined;
  try { email = JSON.parse(Buffer.from((t.id_token || '').split('.')[1], 'base64url').toString()).email; } catch { }
  const old = await getConn();
  const folder_id = old?.folder_id && old.email === email ? old.folder_id : await mkFolder(t.access_token!, '30 is the New 20 合唱影片');
  await saveConn({ refresh_token: t.refresh_token, folder_id, email });
}

async function access(c: Conn) {
  return (await token({ refresh_token: c.refresh_token, grant_type: 'refresh_token' })).access_token!;
}

type SubFolder = 'test_folder_id' | 'photo_folder_id' | 'test_photo_folder_id';

/** 拿子資料夾，沒有就建。好幾支手機同時傳第一張時只有先記下的那個算數，其他人刪掉自己剛建的空資料夾、改用同一個 */
async function subFolder(at: string, c: Conn, key: SubFolder, name: string, parent: string) {
  if (c[key]) return c[key];
  const id = await mkFolder(at, name, parent);
  const won = await rest<unknown[]>(`xmas_settings?key=eq.${KEY}&value->>${key}=is.null`, {
    method: 'PATCH', prefer: 'return=representation', body: { value: { ...c, [key]: id }, updated_at: new Date().toISOString() },
  });
  if (won.length) return (c[key] = id);
  await removeFile(id);
  const now = await getConn();
  if (!now?.[key]) throw new Error('Google 雲端連結剛剛變更，請再補傳一次');
  return (c[key] = now[key]);
}

/** 從 Storage 拿檔案傳到雲端資料夾，回傳檔案 id */
export async function uploadFromStorage(path: string, name: string, test = false, photos = false): Promise<string | null> {
  writable();
  const c = await getConn(); if (!c || !configured()) return null;
  const at = await access(c);
  let parent = c.folder_id;
  if (test) parent = await subFolder(at, c, 'test_folder_id', '測試', parent);
  // 底片相機的照片放在「底片相機」子資料夾（測試的放在 測試/底片相機）
  if (photos) parent = await subFolder(at, c, test ? 'test_photo_folder_id' : 'photo_folder_id', '底片相機', parent);
  const { bytes, type } = await download(path);
  const boundary = 'xmas' + Date.now();
  const meta = JSON.stringify({ name, parents: [parent] });
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${type}\r\n\r\n`,
    bytes, `\r\n--${boundary}--`,
  ]);
  const f = await api<{ id: string }>(at, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body,
  });
  return f.id;
}

/** 刪掉雲端舊檔（重錄時換掉） */
export async function removeFile(id: string) {
  const c = await getConn(); if (!c || !configured()) return;
  const at = await access(c);
  await fetch(`https://www.googleapis.com/drive/v3/files/${enc(id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${at}` } }).catch(() => { });
}

const md = (iso: string) => new Date(iso).toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit' }).replace('/', '-');

/** 把一段短片轉存，並記下雲端檔案 id */
export async function syncClip(c: { id: string; line_no: number; storage_path: string; is_test: boolean; created_at: string; drive_file_id?: string | null }, name: string) {
  const ext = c.storage_path.split('.').pop();
  const id = await uploadFromStorage(c.storage_path, `${md(c.created_at)} 第${c.line_no}句 ${name}.${ext}`, c.is_test);
  if (id) await rest(`xmas_clips?id=eq.${enc(c.id)}`, { method: 'PATCH', body: { drive_file_id: id } });
  return id;
}

/** 把一張底片照片轉存，並記下雲端檔案 id */
export async function syncPhoto(ph: { id: string; shot_no: number; storage_path: string; is_test: boolean; taken_at: string }, name: string) {
  const id = await uploadFromStorage(ph.storage_path, `${md(ph.taken_at)} ${name} 第${String(ph.shot_no).padStart(2, '0')}張.jpg`, ph.is_test, true);
  if (id) await rest(`xmas_photos?id=eq.${enc(ph.id)}`, { method: 'PATCH', body: { drive_file_id: id } });
  return id;
}
