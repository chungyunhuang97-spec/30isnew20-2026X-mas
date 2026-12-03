import 'server-only';
import { NextResponse } from 'next/server';
export const ok = (data: unknown = { ok: true }) => NextResponse.json(data);
export const bad = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
export async function body<T>(req: Request): Promise<T> {
  try { return await req.json() as T; } catch { return {} as T; }
}
export const clean = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);
