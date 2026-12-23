import { redirect } from 'next/navigation';
import Recorder from './Recorder';
import { rest, enc } from '@/lib/db';
import { LINES } from '@/lib/lyrics';
import { SCHEDULE, FINAL_LINE } from '@/lib/config';
import { fmtMD } from '@/lib/time';
import { me, canJoin, getSettings, today, makeupLines, type Clip } from '@/lib/state';

export const dynamic = 'force-dynamic';

export default async function RecordPage({ searchParams }: { searchParams: Promise<{ line?: string }> }) {
  const p = await me();
  if (!p) redirect('/');
  if (!canJoin(p)) redirect('/home'); // 交換者和用 LINE 登入的來賓可以錄
  const s = await getSettings();
  const t = today(s, p);
  const done = new Set((await rest<Clip[]>(`xmas_clips?participant_id=eq.${enc(p.id)}&is_test=eq.${t.simulated}&select=line_no`)).map(c => c.line_no));
  // ?line=N：補錄之前漏掉的那句。不能補的（已交過、還沒到）回合唱頁，不要默默換成別句
  const want = Number((await searchParams).line) || 0;
  const makeup = want > 0 && want !== t.line;
  if (makeup && !makeupLines(s, done).includes(want)) redirect('/chorus');
  // 不在錄影日：用第一句當練習，不上傳
  const practice = !makeup && !t.canRecord;
  const lineNo = makeup ? want : practice ? 1 : t.line!;
  const note = makeup ? null : t.line === FINAL_LINE && t.canRecord ? '最後一句：大家擠進同一個畫面，一起唱。' : t.beforeStart ? `正式錄影 ${fmtMD(SCHEDULE[0].date)} 開始，現在先練習，不會上傳。`
    : t.line === FINAL_LINE ? '最後一句今晚在現場由 Joe 的手機錄全員合唱，現在只能練習。'
    : practice ? '倒數合唱已結束，這裡只能練習。' : null;
  return (
    <Recorder lineNo={lineNo} line={LINES[lineNo - 1]} practice={practice} note={note} makeup={makeup} hasExisting={!practice && done.has(lineNo)} dateLabel={makeup ? `補錄 ${fmtMD(SCHEDULE[lineNo - 1].date)}` : fmtMD(t.date)} />
  );
}
