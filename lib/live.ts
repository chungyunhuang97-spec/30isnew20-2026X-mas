import 'server-only';
import { rest, enc } from './db';
import { SUPABASE_URL } from './config';
import { isFinalRecorder, type Card, type Participant } from './state';
import { giftColorOf } from './giftColor';

export const LOT_SECONDS = 30;
export const ENDGAME_SECONDS = 60;
export const STEP = 50;
export const PEEK_CUTOFF_MS = 5000;
export const FEE_POOL = [200, 300, 400, 600, 800, 1200];

export type Phase = 'pre' | 'checkin' | 'draw' | 'auction' | 'settled' | 'endgame' | 'unwrap' | 'done';
export type Swap = { from: string; to: string; state: 'pending' | 'accepted' | 'declined' | 'expired'; at: string } | null;
export type Live = {
  id: 1; phase: Phase; lot_owner: string | null; lot_no: number; lot_state: 'idle' | 'open' | 'closed';
  lot_ends_at: string | null; endgame_ends_at: string | null; swap: Swap; version: number; updated_at: string;
  next_owner: string | null; last_result: { owner: string; sold: boolean; winner?: string; price?: number; lot_no: number } | null;
};
export type Seat = {
  participant_id: string; checked_in_at: string | null; base_fee: number | null; fee: number | null;
  prop: 'peek' | 'swap' | null; prop_used_at: string | null; gift_owner: string | null; won_price: number | null;
};
export type Lot = {
  owner_id: string; status: 'pending' | 'open' | 'sold' | 'unsold' | 'assigned'; lot_no: number | null;
  winner_id: string | null; price: number | null; extended: number; round: number; opened_at: string | null; closed_at: string | null;
};
export type Bid = { id: number; lot_owner: string; bidder_id: string; amount: number; created_at: string };

export const getLive = async () => (await rest<Live[]>('xmas_live?id=eq.1&select=*'))[0];
export const getSeats = () => rest<Seat[]>('xmas_seats?select=*');
export const getLots = () => rest<Lot[]>('xmas_lots?select=*&order=lot_no.asc.nullslast');

export async function patchLive(body: Partial<Live>, bump = true) {
  const live = await getLive();
  await rest('xmas_live?id=eq.1', {
    method: 'PATCH',
    body: { ...body, ...(bump ? { version: live.version + 1 } : {}), updated_at: new Date().toISOString() },
  });
}

/** 通知所有手機重新抓狀態。失敗沒關係，手機會輪詢 */
export async function ping() {
  const k = process.env.SUPABASE_SECRET_KEY;
  if (!k) return;
  const h: Record<string, string> = { apikey: k, 'Content-Type': 'application/json' };
  if (k.startsWith('eyJ')) h.Authorization = `Bearer ${k}`;
  try {
    await fetch(`${SUPABASE_URL}/realtime/v1/api/broadcast`, {
      method: 'POST', headers: h, cache: 'no-store',
      body: JSON.stringify({ messages: [{ topic: 'xmas-live', event: 'changed', payload: { t: Date.now() } }] }),
    });
  } catch { /* ignore */ }
}

/** 時間到就結標（任何人抓狀態時順便觸發，資料庫端上鎖，不會重複結） */
export async function closeIfDue(live: Live): Promise<boolean> {
  if (live.phase !== 'auction' || live.lot_state !== 'open' || !live.lot_ends_at) return false;
  if (Date.now() < Date.parse(live.lot_ends_at)) return false;
  const r = await rest<{ noop?: boolean }>('rpc/xmas_close_lot', { method: 'POST', body: {} });
  if (r && !r.noop) { await ping(); return true; }
  return false;
}

/** 終局時間到，未回覆的換物邀請作廢 */
export async function expireSwapIfDue(live: Live): Promise<boolean> {
  if (live.phase !== 'endgame' || !live.endgame_ends_at) return false;
  if (Date.now() < Date.parse(live.endgame_ends_at)) return false;
  if (live.swap?.state !== 'pending') return false;
  await patchLive({ swap: { ...live.swap, state: 'expired' } });
  await ping();
  return true;
}

function shuffle<T>(a: T[]): T[] {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

/** 抽片酬與道具卡。只算已報到的交換者。
 *  主辦看得到後台，為了公平不參加換物卡的抽選，固定拿偷看卡；其他人機率均等 */
export async function drawFees(playerIds: string[]) {
  const n = playerIds.length;
  if (n < 2) throw new Error('至少要兩位交換者報到');
  const pool = n >= FEE_POOL.length ? FEE_POOL.slice() : FEE_POOL.slice(FEE_POOL.length - n);
  while (pool.length < n) pool.push(FEE_POOL[Math.floor(Math.random() * FEE_POOL.length)]);
  const fees = shuffle(pool);
  const people = await rest<Pick<Participant, 'id' | 'kind' | 'name'>[]>('xmas_participants?kind=eq.player&select=id,kind,name');
  const hosts = new Set(people.filter(isFinalRecorder).map(p => p.id));
  const eligible = playerIds.filter(id => !hosts.has(id));
  const swapId = eligible[Math.floor(Math.random() * eligible.length)];
  const seats = playerIds.map((pid, i) => ({
    participant_id: pid, base_fee: fees[i], fee: fees[i],
    prop: pid === swapId ? 'swap' : 'peek', prop_used_at: null, gift_owner: null, won_price: null,
  }));
  await rest('xmas_seats?on_conflict=participant_id', { method: 'POST', body: seats, prefer: 'resolution=merge-duplicates' });
  await rest('xmas_lots?owner_id=not.is.null', { method: 'DELETE' });
  await rest('xmas_bids?id=not.is.null', { method: 'DELETE' });
  await rest('xmas_peeks?bidder_id=not.is.null', { method: 'DELETE' });
  await rest('xmas_lots', { method: 'POST', body: playerIds.map(owner_id => ({ owner_id })) });
}

/** 開下一件（亮出禮物，還不能出價）。第一件隨機，之後用結標時算好的 next_owner */
export async function openNext(): Promise<string> {
  const live = await getLive();
  if (live.lot_state === 'open') throw new Error('還有禮物在競標中');
  if (!['draw', 'auction'].includes(live.phase)) throw new Error('現在不是競標階段');
  let owner = live.next_owner;
  let no = live.lot_no + 1;
  const now = new Date();
  if (!owner) {
    const pend = await rest<Lot[]>('xmas_lots?status=eq.pending&select=owner_id');
    if (pend.length) owner = pend[Math.floor(Math.random() * pend.length)].owner_id;
  }
  if (owner) {
    await rest(`xmas_lots?owner_id=eq.${enc(owner)}`, { method: 'PATCH', body: { status: 'open', lot_no: no, opened_at: now.toISOString() } });
  } else {
    // 一般禮物都開完了：流標的禮物再拍一輪（第二輪再流標才分配）
    const [lots, seats] = await Promise.all([getLots(), getSeats()]);
    const re = rerunnable(lots, seats);
    if (!re.length) throw new Error('沒有待開標的禮物了');
    const l = re[0];
    owner = l.owner_id; no = l.lot_no || no;
    await rest(`xmas_bids?lot_owner=eq.${enc(owner)}`, { method: 'DELETE' });
    await rest(`xmas_lots?owner_id=eq.${enc(owner)}`, { method: 'PATCH', body: { status: 'open', round: 2, extended: 0, opened_at: now.toISOString() } });
  }
  // 先亮出禮物讓大家看小卡，主辦按「開始競標」才開始倒數（lot_ends_at 是空的就是還沒開始）
  await patchLive({
    phase: 'auction', lot_owner: owner, lot_no: no, lot_state: 'open', next_owner: null, last_result: null,
    lot_ends_at: null,
  });
  return owner;
}

/** 開始競標：開始倒數 */
export async function startBidding() {
  const live = await getLive();
  if (live.phase !== 'auction' || live.lot_state !== 'open') throw new Error('先開下一件');
  if (live.lot_ends_at) throw new Error('已經開始了');
  await patchLive({ lot_ends_at: new Date(Date.now() + LOT_SECONDS * 1000).toISOString() });
}

/** 可以再拍一輪的流標禮物：第一輪流標，而且還有沒禮物、不是主人的人能出價 */
export function rerunnable(lots: Lot[], seats: Seat[]) {
  const giftless = seats.filter(x => x.fee !== null && !x.gift_owner).map(x => x.participant_id);
  return lots.filter(l => l.status === 'unsold' && (l.round ?? 1) < 2 && giftless.some(g => g !== l.owner_id))
    .sort((a, b) => (a.lot_no ?? 0) - (b.lot_no ?? 0));
}

/** 全部開完後：流標禮物分還沒有禮物的人，不能拿到自己的 */
export async function settle() {
  const [seats, lots] = await Promise.all([getSeats(), getLots()]);
  if (lots.some(l => l.status === 'pending' || l.status === 'open')) throw new Error('還有禮物沒開標');
  const giftless = seats.filter(s => s.fee !== null && !s.gift_owner).map(s => s.participant_id);
  const unsold = lots.filter(l => l.status === 'unsold').map(l => l.owner_id);
  const pairs: [string, string][] = [];
  const perm = findDerangement(giftless, unsold);
  if (perm) {
    giftless.forEach((p, i) => pairs.push([p, perm[i]]));
  } else if (giftless.length === 1) {
    // 只剩一個人且流標的就是他自己的禮物：跟另一位得標者互換
    const p = giftless[0];
    const other = shuffle(seats.filter(s => s.gift_owner && s.participant_id !== p && s.gift_owner !== p))[0];
    if (!other) throw new Error('無法分配，請手動處理');
    pairs.push([p, other.gift_owner!]);
    pairs.push([other.participant_id, p]);
  } else throw new Error('無法分配，請手動處理');
  for (const [pid, gift] of pairs) {
    await rest(`xmas_seats?participant_id=eq.${enc(pid)}`, { method: 'PATCH', body: { gift_owner: gift } });
    await rest(`xmas_lots?owner_id=eq.${enc(gift)}&status=eq.unsold`, { method: 'PATCH', body: { status: 'assigned', winner_id: pid, price: 0 } });
  }
  await patchLive({ phase: 'settled', lot_state: 'idle', lot_owner: null, next_owner: null });
}

function findDerangement(people: string[], gifts: string[]): string[] | null {
  if (people.length !== gifts.length) return null;
  for (let t = 0; t < 400; t++) {
    const g = shuffle(gifts);
    if (people.every((p, i) => p !== g[i])) return g;
  }
  return null;
}

/** 換物卡：發起者換到 target 手上的禮物，target 拿到發起者的。兩邊都不能拿到自己準備的 */
export function swapAllowed(seats: Seat[], from: string, to: string): string | null {
  if (from === to) return '不能選自己';
  const a = seats.find(s => s.participant_id === from);
  const b = seats.find(s => s.participant_id === to);
  if (!a?.gift_owner || !b?.gift_owner) return '對方還沒有禮物';
  if (b.gift_owner === from) return '那是你自己準備的禮物';
  if (a.gift_owner === to) return '對方會拿回自己準備的禮物';
  return null;
}

type Named = Pick<Participant, 'id' | 'name' | 'avatar_url'>;

/** 給每支手機的個人化狀態。禮物主人在拆禮物前不公開 */
export async function buildState(viewer: { id: string | null; kind: 'player' | 'guest' | 'admin' }) {
  let live = await getLive();
  if ((await closeIfDue(live)) || (await expireSwapIfDue(live))) live = await getLive();
  const [seats, lots, people, cards] = await Promise.all([
    getSeats(), getLots(),
    rest<Named[]>('xmas_participants?kind=eq.player&select=id,name,avatar_url&order=sort.asc,created_at.asc'),
    rest<Card[]>('xmas_cards?select=participant_id,kw1,kw2,kw3,kw4,line'),
  ]);
  const admin = viewer.kind === 'admin';
  const reveal = admin || live.phase === 'unwrap' || live.phase === 'done';
  const nameOf = (id: string | null | undefined) => people.find(p => p.id === id)?.name || '';
  const order = people.map(p => p.id);
  const colorOf = (id: string | null | undefined) => admin && id ? giftColorOf(id, order) : null;
  const cardOf = (owner: string) => {
    const c = cards.find(x => x.participant_id === owner);
    return { kws: [c?.kw1 || '', c?.kw2 || '', c?.kw3 || ''], line: c?.line || '' };
  };
  const lotNoOf = (owner: string | null) => lots.find(l => l.owner_id === owner)?.lot_no ?? null;
  /** 玩家看到的禮物代稱：小卡公開的三個關鍵字 */
  const kwsOf = (owner: string | null | undefined) => owner ? cardOf(owner).kws.filter(Boolean).map(k => `#${k}`).join(' ') || '（沒填關鍵字）' : '';

  let lot = null;
  if (live.lot_owner && (live.phase === 'auction' || live.phase === 'draw')) {
    const bids = await rest<Bid[]>(`xmas_bids?lot_owner=eq.${enc(live.lot_owner)}&select=*&order=amount.desc,id.asc&limit=8`);
    const l = lots.find(x => x.owner_id === live.lot_owner);
    lot = {
      no: live.lot_no, state: live.lot_state, endsAt: live.lot_ends_at, extended: l?.extended || 0, round: l?.round || 1,
      card: cardOf(live.lot_owner),
      owner: admin ? nameOf(live.lot_owner) : null,
      color: colorOf(live.lot_owner),
      isMine: viewer.id === live.lot_owner,
      bids: bids.map(b => ({ name: nameOf(b.bidder_id), amount: b.amount, mine: b.bidder_id === viewer.id, at: b.created_at })),
    };
  }

  const mySeat = seats.find(s => s.participant_id === viewer.id) || null;
  let me = null;
  if (viewer.kind === 'player' && viewer.id) {
    let peek: string | null = null;
    if (mySeat?.prop === 'peek' && mySeat.prop_used_at) {
      const pk = await rest<{ lot_owner: string }[]>(`xmas_peeks?bidder_id=eq.${enc(viewer.id)}&select=lot_owner`);
      const target = pk[0]?.lot_owner;
      // 偷看結果只在那件競標中有效
      if (target && target === live.lot_owner && live.lot_state === 'open')
        peek = cards.find(c => c.participant_id === target)?.kw4 || '（對方沒填）';
    }
    me = {
      id: viewer.id,
      checkedIn: !!mySeat?.checked_in_at,
      baseFee: mySeat?.base_fee ?? null, fee: mySeat?.fee ?? null,
      prop: mySeat?.prop ?? null, propUsed: !!mySeat?.prop_used_at,
      peek,
      gift: mySeat?.gift_owner ? { no: lotNoOf(mySeat.gift_owner), card: cardOf(mySeat.gift_owner), price: mySeat.won_price, from: reveal ? nameOf(mySeat.gift_owner) : null } : null,
      myLotNo: lotNoOf(viewer.id),
    };
  }

  const seatOf = (id: string) => seats.find(s => s.participant_id === id);
  const roster = people.map(p => {
    const s = seatOf(p.id);
    return {
      id: p.id, name: p.name, avatar: p.avatar_url,
      checkedIn: !!s?.checked_in_at, seated: s?.fee != null,
      hasGift: !!s?.gift_owner, giftNo: s?.gift_owner ? lotNoOf(s.gift_owner) : null, giftKws: kwsOf(s?.gift_owner),
      fee: admin ? s?.fee ?? null : null, prop: admin ? s?.prop ?? null : null,
    };
  });

  const results = lots.filter(l => l.lot_no !== null && l.status !== 'open' && l.status !== 'pending').map(l => ({
    no: l.lot_no, status: l.status, round: l.round || 1, winner: nameOf(l.winner_id), price: l.price, card: cardOf(l.owner_id),
    owner: reveal ? nameOf(l.owner_id) : null,
    color: colorOf(l.owner_id),
  }));
  const pendingCount = lots.filter(l => l.status === 'pending').length;
  const rerunCount = live.phase === 'auction' ? rerunnable(lots, seats).length : 0;

  let endgame = null;
  if (live.phase === 'endgame' || live.phase === 'unwrap' || live.phase === 'done') {
    const sw = live.swap;
    const holder = seats.find(s => s.prop === 'swap');
    endgame = {
      endsAt: live.endgame_ends_at,
      holderIsMe: !!holder && holder.participant_id === viewer.id,
      holderUsed: !!holder?.prop_used_at,
      swap: sw ? { from: nameOf(sw.from), to: nameOf(sw.to), state: sw.state, at: sw.at, toMe: sw.to === viewer.id, fromMe: sw.from === viewer.id, fromNo: lotNoOf(seatOf(sw.from)?.gift_owner ?? null), toNo: lotNoOf(seatOf(sw.to)?.gift_owner ?? null), fromKws: kwsOf(seatOf(sw.from)?.gift_owner), toKws: kwsOf(seatOf(sw.to)?.gift_owner) } : null,
      targets: holder && holder.participant_id === viewer.id
        ? seats.filter(s => s.gift_owner && !swapAllowed(seats, holder.participant_id, s.participant_id))
          .map(s => ({ id: s.participant_id, name: nameOf(s.participant_id), giftNo: lotNoOf(s.gift_owner), giftKws: kwsOf(s.gift_owner) }))
        : [],
      holder: admin ? nameOf(holder?.participant_id) : null,
    };
  }

  const unwrap = live.phase === 'unwrap' || live.phase === 'done'
    ? seats.filter(s => s.gift_owner).map(s => ({
      to: nameOf(s.participant_id), from: nameOf(s.gift_owner), no: lotNoOf(s.gift_owner), price: s.won_price,
      card: cardOf(s.gift_owner!), kw4: cards.find(c => c.participant_id === s.gift_owner)?.kw4 || '',
    })).sort((a, b) => (a.no ?? 99) - (b.no ?? 99))
    : null;

  return {
    serverNow: Date.now(), version: live.version, phase: live.phase,
    lot, me, roster, results, pendingCount, lotColors: admin ? lots.map(l => ({ no: l.lot_no, status: l.status, color: colorOf(l.owner_id), winner: l.winner_id ? nameOf(l.winner_id) : null, price: l.price })) : [], rerunCount, totalLots: lots.length, endgame, unwrap,
    lastResult: live.lot_state === 'closed' && live.last_result
      ? { no: live.last_result.lot_no, sold: live.last_result.sold, winner: nameOf(live.last_result.winner), price: live.last_result.price ?? null, winnerIsMe: live.last_result.winner === viewer.id }
      : null,
    // 只給張數，不給是誰用的、看了哪一份
    peeksUsed: seats.filter(x => x.prop === 'peek' && x.prop_used_at).length,
    hasNext: !!live.next_owner || pendingCount > 0 || rerunCount > 0,
  };
}
export type LiveState = Awaited<ReturnType<typeof buildState>>;

/** 競標全部歸零（彩排後用） */
export async function resetLive() {
  await rest('xmas_bids?id=not.is.null', { method: 'DELETE' });
  await rest('xmas_peeks?bidder_id=not.is.null', { method: 'DELETE' });
  await rest('xmas_lots?owner_id=not.is.null', { method: 'DELETE' });
  await rest('xmas_seats?participant_id=not.is.null', { method: 'DELETE' });
  await patchLive({ phase: 'pre', lot_owner: null, lot_no: 0, lot_state: 'idle', lot_ends_at: null, endgame_ends_at: null, swap: null, next_owner: null, last_result: null });
}
