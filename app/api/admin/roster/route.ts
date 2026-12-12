import { rest, enc, removeObjects } from '@/lib/db';
import { ok, bad, body, clean } from '@/lib/http';
import { isAdmin } from '@/lib/session';
import type { Clip } from '@/lib/state';
export const runtime = 'nodejs';

type Req = { action: 'add' | 'rename' | 'delete' | 'unbind' | 'reorder'; id?: string; name?: string; ids?: string[] };

export async function POST(req: Request) {
  if (!(await isAdmin())) return bad('未登入', 401);
  const b = await body<Req>(req);
  try { return await run(b); }
  catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    console.error('roster', b.action, m);
    if (/23505|duplicate/i.test(m)) return bad('名單裡已經有這個名字', 409);
    return bad(`儲存失敗：${m.slice(0, 120)}`, 500);
  }
}

async function run(b: Req) {
  switch (b.action) {
    case 'add': {
      const name = clean(b.name, 16);
      if (!name) return bad('請輸入名字');
      await rest('xmas_participants', { method: 'POST', body: { kind: 'player', name, sort: Date.now() % 1e9 } });
      return ok();
    }
    case 'rename': {
      const name = clean(b.name, 16);
      if (!b.id || !name) return bad('缺少資料');
      const r = await rest<{ id: string; name: string }[]>(`xmas_participants?id=eq.${enc(b.id)}&select=id,name`, { method: 'PATCH', body: { name }, prefer: 'return=representation' });
      if (!r?.length) return bad('找不到這個人，可能已被刪除', 404);
      return ok({ ok: true, name: r[0].name });
    }
    case 'unbind': {
      if (!b.id) return bad('缺少資料');
      await rest(`xmas_participants?id=eq.${enc(b.id)}`, { method: 'PATCH', body: { line_user_id: null } });
      return ok();
    }
    case 'delete': {
      if (!b.id) return bad('缺少資料');
      const clips = await rest<Clip[]>(`xmas_clips?participant_id=eq.${enc(b.id)}&select=storage_path`);
      await removeObjects(clips.map(c => c.storage_path));
      await rest(`xmas_participants?id=eq.${enc(b.id)}`, { method: 'DELETE' });
      return ok();
    }
    case 'reorder': {
      for (const [i, id] of (b.ids || []).entries())
        await rest(`xmas_participants?id=eq.${enc(id)}`, { method: 'PATCH', body: { sort: i } });
      return ok();
    }
  }
  return bad('未知動作');
}
