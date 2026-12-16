import { redirect } from 'next/navigation';
import Recorder from './Recorder';
import { rest, enc } from '@/lib/db';
import { LINES } from '@/lib/lyrics';
import { SCHEDULE, FINAL_LINE } from '@/lib/config';
import { fmtMD } from '@/lib/time';
import { me, canJoin, getSettings, today, type Clip } from '@/lib/state';

export const dynamic = 'force-dynamic';

export default async function RecordPage() {
  const p = await me();
  if (!p) redirect('/');
  if (!canJoin(p)) redirect('/home'); // 交換者和用 LINE 登入的來賓可以錄
  const s = await getSettings();
  const t = today(s, p);
  // 不在錄影日：用第一句當練習，不上傳
  const practice = !t.canRecord;
  const lineNo = practice ? 1 : t.line!;
  const [existing] = practice ? [] : await rest<Clip[]>(`xmas_clips?participant_id=eq.${enc(p.id)}&line_no=eq.${lineNo}&is_test=eq.${t.simulated}&select=id`);
  const note = t.line === FINAL_LINE && t.canRecord ? '最後一句：大家擠進同一個畫面，一起唱。' : t.beforeStart ? `正式錄影 ${fmtMD(SCHEDULE[0].date)} 開始，現在先練習，不會上傳。`
    : t.line === FINAL_LINE ? '最後一句今晚在現場由 Joe 的手機錄全員合唱，現在只能練習。'
    : practice ? '倒數合唱已結束，這裡只能練習。' : null;
  return (
    <Recorder lineNo={lineNo} line={LINES[lineNo - 1]} practice={practice} note={note} hasExisting={!!existing} dateLabel={fmtMD(t.date)} />
  );
}
