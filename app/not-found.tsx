import Link from 'next/link';
import { Curtain } from './error';

export default function NotFound() {
  return <Curtain title="Off script" en="找不到這一頁" body="這個網址不在今晚的節目單上。" action={<Link className="btn solid" href="/">回到首頁</Link>} />;
}
