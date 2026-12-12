import { redirect } from 'next/navigation';

/** 舊的當天控制台網址：改到後台的「首映夜」分頁 */
export default function GreenroomLive() {
  redirect('/greenroom#tonight');
}
