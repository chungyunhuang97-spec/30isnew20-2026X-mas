import { redirect } from 'next/navigation';
import ClaimList from './ClaimList';
import { getPending } from '@/lib/session';
import { me, players, getSettings } from '@/lib/state';

export const dynamic = 'force-dynamic';

export default async function Claim() {
  if (await me()) redirect('/home');
  const [pending, ps, s] = await Promise.all([getPending(), players(), getSettings()]);
  const list = ps.map(p => ({
    id: p.id, name: p.name,
    disabled: pending ? (!!p.line_user_id && p.line_user_id !== pending.sub) : !s.manual_login,
    bound: !!p.line_user_id,
  }));
  return (
    <main className="wrap" style={{ minHeight: '100dvh', paddingTop: 'calc(env(safe-area-inset-top,0px) + 40px)', paddingBottom: 40 }}>
      <span className="cap">{pending ? 'Casting · 對號入座' : 'Manual sign in'}</span>
      <h1 className="disp" style={{ fontSize: 40, margin: '14px 0 6px' }}>Who <span className="it brick">are you</span></h1>
      <p className="muted" style={{ fontSize: 13, margin: '0 0 28px' }}>
        {pending
          ? `${pending.name ? pending.name + '，' : ''}第一次登入，交換者請選你在名單上的名字，其他朋友按最下面的「我是來賓」。之後就會自動帶入。`
          : s.manual_login ? 'LINE 登不進去的時候用這裡，選你的名字就能進去。' : '手動登入目前沒有開放，請回上一頁用 LINE 登入。'}
      </p>
      <ClaimList list={list} guest={!!pending} />
      {!list.length && <p className="faint">主辦還沒建立名單。</p>}
    </main>
  );
}
